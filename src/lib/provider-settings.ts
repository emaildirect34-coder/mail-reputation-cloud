import { z } from 'zod';

/** Implemented operations only; documentary candidates live in provider-directory. */
export const PROVIDERS = [
  { id: 'fotbo', name: 'Fotbo', kind: 'servers', purchase: false, dnsRead: false, coverage: 'Inventaire, catalogue sans achat, contrôle VPS et PTR avec confirmation.' },
  { id: 'linode', name: 'Linode (Akamai)', kind: 'servers', purchase: true, dnsRead: false, coverage: 'Inventaire, catalogue, déploiement et demande PTR. Arrêt et sauvegardes non raccordés.' },
  { id: 'vultr', name: 'Vultr', kind: 'servers', purchase: true, dnsRead: false, coverage: 'Inventaire, catalogue, déploiement et demande PTR. Arrêt et sauvegardes non raccordés.' },
  { id: 'hetzner', name: 'Hetzner Cloud', kind: 'servers', purchase: true, dnsRead: false, coverage: 'Inventaire, catalogue, déploiement et demande PTR. Achat d’IP supplémentaires non raccordé.' },
  { id: 'digitalocean', name: 'DigitalOcean', kind: 'servers', purchase: true, dnsRead: false, coverage: 'Inventaire, catalogue et déploiement. Le changement PTR renomme aussi le Droplet ; SMTP bloqué par défaut.' },
  { id: 'hostinger', name: 'Hostinger VPS', kind: 'servers', purchase: false, dnsRead: false, coverage: 'Connexion et consultation de l’inventaire uniquement. Synchronisation, achat et actions VPS non raccordés ; aucune IP existante déplacée.' },
  { id: 'cloudflare', name: 'Cloudflare', kind: 'dns', purchase: false, dnsRead: true, coverage: 'Zones et enregistrements en lecture ; publication email, DKIM et suivi via les pages Domaines. CDN/WAF non administrés ici.' },
  { id: 'bunny', name: 'Bunny DNS', kind: 'dns', purchase: false, dnsRead: true, coverage: 'Connexion, zones et enregistrements DNS en lecture. Publication automatique email et CDN non raccordés.' },
  { id: 'cloudns', name: 'ClouDNS', kind: 'dns', purchase: false, dnsRead: true, coverage: 'Identifiant + mot de passe API, zones et enregistrements en lecture. Publication automatique email non raccordée.' },
  { id: 'digitalocean_dns', name: 'DigitalOcean DNS', kind: 'dns', purchase: false, dnsRead: true, coverage: 'Connexion DNS distincte, zones et enregistrements en lecture. Publication automatique email non raccordée.' },
  { id: 'google_postmaster', name: 'Google Postmaster Tools', kind: 'reputation', purchase: false, dnsRead: false, coverage: 'Ce formulaire ne raccorde pas Google OAuth. Utilisez la page Gmail Postmaster pour son accès dédié.' },
] as const;

export const providerAccountInput = z.object({
  provider: z.string(), label: z.string().trim().min(1).max(80),
  authType: z.string().default('token'), secret: z.string().trim().min(8).max(8192),
  email: z.string().trim().optional(), authId: z.string().trim().optional(),
}).transform(i => {
  if (!PROVIDERS.some(p => p.id === i.provider) || i.provider === 'google_postmaster') throw new Error('Connexion API non disponible dans ce formulaire.');
  const authType = i.provider === 'cloudflare' && i.authType === 'global' ? 'global' : 'token';
  if (authType === 'global' && !z.string().email().safeParse(i.email).success) throw new Error('Email Cloudflare valide requis.');
  if (i.provider === 'cloudns' && !/^[1-9]\d{0,11}$/.test(i.authId ?? '')) throw new Error('Identifiant API ClouDNS requis (auth-id).');
  return { provider: i.provider, label: i.label, authType,
    secret: i.provider === 'cloudns' ? JSON.stringify({ authId: i.authId, password: i.secret }) : i.secret,
    email: authType === 'global' ? i.email! : null };
});

export const accountVerificationStatus = (provider: string) => provider === 'google_postmaster' ? 'pending' : 'ok';
# Couverture fournisseurs — 13 décembre 2026

## Vérification réelle

Un seul compte fournisseur est enregistré : Cloudflare. La lecture dans une session propriétaire a confirmé deux zones, puis les enregistrements d’une zone. Aucune publication DNS, commande de VPS, modification de PTR, de pool ou de chauffe n’a été exécutée.

Le serveur Hostinger déclaré manuellement n’est pas un compte API connecté. La consultation API Hostinger ajoutée ici ne synchronise pas automatiquement les ressources et ne rattache pas ce serveur existant à un compte.

## Opérations proposées

| Fournisseur | Raccordement actuel | Ce qui reste à compléter |
| --- | --- | --- |
| Fotbo | Inventaire, catalogue, démarrage/arrêt/redémarrage, réinstallation, console, PTR confirmé | Achat, tarification testée avec compte, ajout d’IP, sauvegardes, snapshots, redimensionnement |
| Linode / Vultr / Hetzner | Comptes, inventaire, catalogue, déploiement, demande PTR | Contrôle VPS unifié, sauvegardes, achat/affectation d’IP et vérification réelle des comptes |
| DigitalOcean VPS | Comptes, inventaire, catalogue, déploiement ; PTR via renommage du Droplet | Contrôle VPS unifié, confirmation PTR après propagation ; SMTP bloqué par défaut |
| Hostinger | Vérification et consultation d’inventaire en lecture | Synchronisation avec déclaration existante, actions VPS, PTR, achat |
| Cloudflare | Zones, enregistrements, publication email et suivi via Domaines | Administration CDN/WAF non raccordée ; HTTPS du serveur et autorisations d’écriture distinctes |
| Bunny DNS / ClouDNS / DigitalOcean DNS | Comptes, zones et enregistrements en lecture | Publication email complète, association aux domaines d’envoi et aux contrôles de lancement |
| Google Postmaster | Page Gmail Postmaster dédiée existante | Le formulaire fournisseurs ne fait pas OAuth ; création désactivée, anciens comptes restent en attente |

## Catalogue et intégrations restantes

24 services documentés, pas 24 intégrations complètes : 13 VPS, 9 DNS, 2 services IP.

Sans adaptateur opérationnel : Contabo, OVHcloud VPS/DNS, Scaleway, UpCloud, Hetzner DNS, Route 53, IPXO, InterLIR, Oracle Cloud, IONOS Cloud, Gcore Cloud/DNS, Porkbun.

Chaque raccordement exige le contrat d’authentification et de réponse propre au fournisseur, puis un compte autorisé pour la validation réelle. Les achats, suppressions, réinstallations et autres opérations destructrices restent des actions séparées explicitement confirmées. Un jeton valide ne confirme ni tous les droits API ni le port 25 ni l’autorisation de prospection.

Les sources officielles et restrictions SMTP sont accessibles sur chaque fiche du catalogue. Une location de préfixe ne remplace pas une IP routée sur le VPS.

## Vérifications

- 265 tests réussis, dont 14 tests supplémentaires de credentials, permissions de lecture, pagination, format, tailles et conflits DNS.
- Formulaires ClouDNS et remplacement d’accès vérifiés sans enregistrer de faux compte.
- Lecture des zones et enregistrements Cloudflare vérifiée ; les nouveaux fournisseurs n’ont pas de compte réel connecté.
- Affichage 1280 × 1800 et 458 × 730 vérifié sans débordement de la page.
# Dashboard design
- [x] Simplifier le PTR principal Fotbo et ajouter la préparation protégée du pool Production dans les détails serveur.
- [x] Clarifier le chargement déjà existant des créatifs sponsors et le suivi des liens dans le Studio ; vérifier la réécriture des liens par test.
- [ ] Vérifier le PTR Fotbo et le suivi HTTPS sur VPS réel : attend compte Fotbo connecté et agent/relais opérationnels.
- [x] Ajouter la page Campagnes envoyées avec statistiques par offre et parcours paginés.
- [ ] Vérifier un envoi cx3, la destination et le clic réel : audience de test créée avec la seule adresse autorisée du propriétaire. Tentative dans le studio le 13 décembre 2026 refusée par la protection : l’agent doit annoncer preferencePermit et reprendre ses remontées (dernière remontée observée le 22 novembre). Aucun envoi ni clic simulé ; attend la mise à jour VPS par Codex.
- [x] Recreate the central cockpit from the supplied reference.
- [x] Align the header and navigation with the cockpit reference.
- [x] Verify the signed-in dashboard, navigation and small-screen layout.

# Campaign clarity
- [x] Campaign builder on one page, organized and clear.
- [x] Preserve email, targeting, delivery and advanced settings.
- [x] Verify campaign interactions and sponsor navigation on desktop and mobile.

# Navigation at the top
- [x] Move the site title and the section sub-menus from the left side panel to the top bar.
- [x] Verify the top bar at the user's screen width and on a narrow screen.

# Full-width stacking on every page
- [x] Apply one logic to all dashboard pages: KPIs, details full width, table full width, quick actions at the bottom, no side column.
- [x] Convert all routes: campaigns module, infrastructure, domain & auth, deliverability, data & ops, settings, agent, home cockpit.
- [x] Verify every route renders with no horizontal overflow and no covered content.

# Open
- [ ] Wire the demo buttons and demo data to real delivery services (sending, DNS sync, sponsor APIs).

# Real providers (multi-account)
- [x] Multi-account for every provider: Cloudflare (token or global key), Linode, Vultr, Hetzner, DigitalOcean, Google Postmaster.
- [x] Live server catalogue with prices + direct purchase/deploy of KumoMTA servers.
- [x] Cloudflare zones + one-click mail DNS deployment.
- [ ] Google Postmaster: real data needs a Google OAuth app (blocked on user's Google Cloud credentials).
- [x] Gmail Postmaster live page (API v2, service account)

# Plan par phases (fonctionnel réel)
## Phase 1 — Domaines & authentification
- [x] Domaines réels en base, double DKIM (2 clés RSA 2048 par domaine), SPF, DMARC strict, MTA-STS, TLS-RPT.
- [x] Publication en un clic sur Cloudflare (multi-comptes) + contrôle DNS public en direct.
- [x] rDNS/PTR automatique via Linode sur les IP des serveurs.
## Phase 2 — Serveurs, IP & pools
- [x] Implémenter la synchronisation multi-comptes Linode/Vultr/Hetzner/DigitalOcean, les IPs et plages IPv6, les pools VMTA persistants et les brouillons warmup par FAI.
- [x] Associer domaines et serveurs pour installation DKIM automatique, avec état réel en attente d’agent (phase 3).
- [x] Vérifier connecté les quatre pages, création et relecture d’un pool, tests d’accès et quotas, téléphone sans débordement.
- [ ] Vérifier synchronisation réelle, affectation IP et plan warmup de bout en bout — aucun compte fournisseur ni serveur enregistré.
## Phase 3 — Moteur d'envoi KumoMTA
- [x] Agent sur chaque serveur (installation en une commande), config Lua générée (pools, IPs, quotas warmup, double DKIM), clés DKIM installées automatiquement, état et métriques remontés.
- [ ] Vérifier sur un vrai serveur — aucun serveur enregistré pour l’instant.
## Phase 4 — Campagnes réelles
- [x] Listes/contacts (import CSV), suppression MD5, envoi réel via les agents KumoMTA, désinscription en 1 clic (RFC 8058).
- [ ] Vérifier un envoi réel de bout en bout — aucun serveur avec agent pour l’instant.
## Phase 5 — Événements & logs
- [x] Enregistrer les événements KumoMTA authentifiés et dédupliqués, distinguer injection et livraison, supprimer les adresses en rebond dur/plainte.
- [x] Afficher les vrais journaux filtrables, export CSV et alertes; suspendre les nouvelles injections automatiquement selon les seuils de protection (messages déjà dans KumoMTA non rappelés).
- [x] Vérifier l’API avec 18 événements temporaires, déduplication, rejet d’un message étranger, suspension, 17 suppressions, filtres/CSV connecté et téléphone; données de test nettoyées.
- [ ] Vérifier collecte locale et livraisons sur un vrai serveur; brancher les flux ARF des FAI — aucun serveur actif ni abonnement FBL disponible.
## Phase 6 — IA Gateway & Skills
- [x] Diagnostics IA réels par skill : objet, contenu, DNS et journaux, avec accès vérifiés et données minimisées.
- [x] Propositions avant/après appliquées au brouillon avec confirmation et annulation; DNS reste une action Cloudflare séparée, sans commandes arbitraires.
- [x] Remplacer la démonstration Hermes par une console réelle; analyse réelle et application relues, boutons campagne/journaux vérifiés et fenêtre mobile sans débordement; quatre tests de permissions réussis.
- [ ] Vérifier diagnostic DNS sur un domaine configuré et correction DNS chez Cloudflare — aucun domaine/compte configuré disponible pour cet essai.
- [ ] Connexion OAuth des abonnements ChatGPT/Claude — nécessite une intégration officielle compatible; aucune connexion simulée.
## Phase 7 — Offres sponsors & revenus
- [x] Comptes sponsors multi-comptes, offres persistantes, création/import JSON, connecteur offres Everflow affilié US et liaison au Campaign Builder.
- [x] Journal financier par compte et campagne : revenus en attente/validés/payés/rejetés, dépenses, devises séparées, filtres et export.
- [x] Tableau financier avec résultat, encaissements déclarés, échéances, soldes à recevoir et eCPM basé sur livraisons mesurées; sept tests réussis, parcours connecté (offre, compte, campagne, revenu, dépense, paiement, doublon, devises et CSV), téléphone 390/538 px; données d’essai nettoyées.
- [ ] Vérifier synchronisation Everflow externe — nécessite un compte sponsor et sa clé affilié; les rémunérations multiples/non reconnues sont ignorées explicitement.
- [ ] Import automatique des conversions et rapprochement des paiements sponsors — nécessite le contrat API du réseau et un compte réel; actuellement saisie/import financier, pas de connexion bancaire.

- [x] Mail-Tester : connecteur Lab prêt (contrat docs/CODEX.md)
- [x] Mail-Tester : paramètres HappyDeliver enregistrés ; API privée vérifiée le 15 décembre (contrat distinct du placement).
- [x] Files KumoMTA et Traffic Shaping sur données réelles

# Nouveaux modules (un par un)
- [x] Quarantaine auto des IP en liste noire (vérif horaire, réintégration auto)
- [x] Rapport quotidien 8 h (Slack/Discord/webhook) + envoi immédiat
- [x] Validation d'emails réelle (syntaxe, fautes, MX, jetables, rôles, suppression) + nettoyage de listes
- [x] Pre-Flight Gate branché aux campagnes
- [x] Base clients 149 Go : page + contrat Codex (docs/CODEX.md §3)
- [ ] Base clients : brancher VAULT_URL/VAULT_KEY quand Codex a déployé le serveur
- [x] Scanner réel Réputation & Blacklists
- [x] rDNS/PTR automatique
- [x] Testeur de placement Inbox/Spam/Promo (page + contrat §4)
- [ ] Placement : Codex doit livrer §4 sur le VPS Mail-Tester avec les boîtes témoins
- [x] Webhooks réels signés (livrés, rebonds, plaintes, désinscriptions)
- [x] Aperçu email ordinateur/mobile/sombre + insertion des variables
- [x] Optimiseur IA d'objets
- [x] Tracking clics/ouvertures sur vos sous-domaines (t.domaine, Caddy sur serveurs)
- [x] Régulation dynamique par FAI + FBL (ralentit auto selon plaintes/rebonds/reports de la dernière heure)
- [x] Postback S2S : conversions sponsors en temps réel (URL par compte, {click_id}, dédoublonnage par transaction)

# Studio campagne Cortex
- [x] Réorganiser la page existante en studio unique fidèle aux captures, avec les options actuelles.
- [x] Vérifier le brouillon, les contrôles et les affichages ordinateur/mobile.
- [x] Appliquer les changements Codex 0047–0086, régénérer les types et résoudre les incompatibilités ; 132 tests réussis.

# Sponsor cx3 / Cake
- [x] Enregistrer cx3, les adresses et le numéro affilié des captures.
- [x] Ajouter Cake et les paramètres sponsors avec clés privées côté serveur.
- [x] Vérifier les tests, l’interface et la synchronisation réelle Cake.
- [x] Appliquer la devise USD confirmée ; relancer et vérifier l’import.

# Cake — créatifs et suivi sponsors
- [x] Synchroniser campagnes approuvées, créatifs HTML et liens Cake avec macros.
- [x] Synchroniser revenus quotidiens USD sans doubler le journal financier.
- [x] Organiser les offres et créer le suivi sponsors avec clics, conversions et paiements déclarés.
- [x] Vérifier synchronisation réelle, tests et affichage ordinateur/mobile.
- [ ] Connexion automatique portail : bloquée, aucun contrat d’authentification Cake documenté.
- [ ] Paiements Cake automatiques : bloqués, API reporting ne confirme pas les encaissements.
- [x] Extraire et conserver les images relatives des kits ; vérifier leur affichage réel.
- [ ] Google Drive privé automatique : nécessite une connexion Drive et l’identification du dossier autorisé.

# Catalogue sponsors compact
- [x] Reprendre le thème du site sur le catalogue et le suivi revenus, choisir un sponsor et afficher son pilote en badge.
- [x] Supprimer les colonnes Compte/Modèle, mettre le modèle à côté du nom et faire tenir le tableau.
- [x] Documenter les pilotes disponibles et les sponsors recommandés sans simuler de connexion.
- [x] Vérifier les interactions et les affichages ordinateur/mobile.
- [ ] Raccorder de nouveaux réseaux Cake, TUNE ou Affise : nécessite un sponsor choisi, son compte autorisé et ses identifiants.

# Espaces pilotes & connexions sponsors
- [x] Ajouter les pilotes TUNE/Affise avec contrats API bornés et tests.
- [x] Créer un espace et une connexion par pilote, plusieurs comptes et offres filtrées.
- [x] Ajouter les revenus disponibles (Cake et TUNE) et les liens des campagnes avec macros.
- [x] Vérifier les pages, les protections d’activation et les tests.
- [ ] Vérifier les synchronisations TUNE/Affise réelles : attend les comptes, adresses réseau et clés de l’utilisateur.

- [ ] Reporting quotidien Affise/Everflow : nécessite validation des montants affiliés et du contrat de réponse avec le compte réel ; journal financier et liens disponibles.

# Pilote automatique sans IA
- [x] Compléter les décisions protectrices événementielles et leurs observations persistantes.
- [x] Relier le warm-up à des résultats SMTP mesurés et le freinage au générateur KumoMTA ; corriger l’état actif interdit et le quota cumulé attribué à chaque IP.
- [x] Afficher une console de pilotage et un classement eCPM attribué, sans changer les offres approuvées.
- [x] Vérifier règles, intégration SQL isolée et affichage connecté ordinateur/mobile ; documenter les limites et le déploiement VPS.

- [ ] Déploiement et validation réelle : attend publication du site puis mise à jour de l’agent par Codex ; valider cx3, contrôles locaux 421/451 et quotas quotidiens partagés. Aucun email envoyé ici.
- [ ] Notifications externes : contrôle horaire configuré ; attend identifiants Telegram/WhatsApp et premier passage publié.
- [ ] Raccordements externes : Vault 149 Go, boîtes témoins, comptes TUNE/Affise, relais DMARC et watchdog local ; attend services/identifiants et déploiement VPS.
- [ ] Allocation 90/10 automatique : recommandations disponibles ; attend résultats attribués suffisants et approbation explicite d’un protocole multi-offres avant tout changement d’audience/créatif.

# Installation simple & Fotbo
- [x] Créer l’installateur unique avec configuration, interfaces et suivi réel.
- [x] Ajouter Fotbo aux comptes et à la synchronisation VPS avec contrat officiel vérifié.
- [x] Vérifier les tests, la compilation et l’affichage ordinateur/mobile.
- [ ] Vérification Fotbo réelle : attend un compte autorisé et son jeton API dans le formulaire Comptes fournisseurs ; achat automatique attend validation des formats de création, tarifs et réponse fournisseur.
- [ ] SSH direct sur VPS existant : relais et formulaires fournis ; attend le VPS de contrôle et son déploiement Codex, puis publication.

# VPS, Fotbo & rapports — 13 décembre
- [x] Suivi VPS/agents/IP avec événements récents ; test TCP 25 exécuté depuis le VPS et résultats authentifiés.
- [x] Espace Fotbo multi-comptes, détails, catalogue réel et synchronisation VPS/IP ; réutiliser l’installateur KumoMTA.
- [x] Rapport quotidien persistant, mesures distinctes, seuils 0,08 %/3 %, horaire Paris été/hiver.
- [x] Calculer une prévision 90/10 dans chaque plafond warm-up, sans augmenter les quotas.
- [ ] Vérifier le test port 25 depuis un VPS réel : attend publication puis exécution du contrôle par Codex sur le VPS.
- [ ] Activer le trafic 90/10 cx3/TUNE : aucun compte TUNE, campagne, livraison SMTP ni revenu attribué en base à la vérification ; attend connexion TUNE et mesures, puis protocole multi-offres approuvé.
- [ ] Achat Fotbo / choix OS depuis le site : aucun compte Fotbo ; attend jeton et validation du contrat de prix/création. Création désactivée, aucune commande payante effectuée.
- [ ] SSH distant : relais fourni ; attend son déploiement sur le VPS de contrôle et les clés d’hôte vérifiées. Aucune connexion distante testée.
- [ ] Premier rapport quotidien automatique et notifications : attend publication et canal de notification configuré.

# Délivrabilité industrielle — nouvelles captures
- [x] Réorganiser Serveurs d’envoi et ajouter les pages interfaces, bulk, cloud, réinstallation et état des services.
- [x] Ajouter configuration globale/par serveur bornée, règles FAI et aperçu des catégories SMTP adapté à KumoMTA.
- [x] Ajouter commandes agent structurées avec résultats confirmés et protocole Codex ; ne pas exécuter de SSH arbitraire.
- [x] Ajouter gestion privée des groupes SMTP et comptes Email API, sans déclarer les connexions non testées actives.
- [x] Vérifier navigation, règles, affichage ordinateur/téléphone et compiler ; documenter les raccordements externes restants.

- [ ] Confirmer les opérations, IP découvertes et installation sur VPS réel : attend publication puis déploiement du contrôleur par Codex sur l’agent existant.
- [ ] Activer tests/envoi SMTP et Email API : stockage privé prêt ; attend connecteurs spécifiques, identifiants complets et validation de compte, sans bascule automatique de campagnes.
- [ ] Achat Fotbo et OS supplémentaires : attend compte Fotbo autorisé et validation des contrats fournisseur ; aucune commande payante effectuée.

# Installation SSH automatique
- [x] Ajouter relais authentifié, demandes chiffrées et baux exclusifs.
- [x] Raccorder les formulaires simple/bulk, progression et confirmations.
- [x] Fournir le relais Python et le contrat Codex ; vérifier chiffrement, baux SQL isolés, révocation, formulaires ordinateur/téléphone et sécurité.
- [ ] Installation réelle : attend le choix du VPS relais, son déploiement Codex, la publication et les accès des VPS cibles.

- [x] Tester en lecture seule les clés SendGrid/Mailgun/Postmark/SparkPost (aucun email envoyé, aucun raccordement automatique aux campagnes).
- [ ] Choix du moteur (KumoMTA / Email API) dans le studio et audience du Coffre 149 Go : attend un connecteur d’envoi validé et le serveur Coffre de Codex.

# Checklist pré-vol
- [x] Ajouter PTR public, pool marketing, agent, statut Fotbo et HTTPS de suivi, réutilisés avant chaque lancement.
- [x] Vérifier la checklist connectée et les tests ; affichage desktop et téléphone sans débordement.
- [x] Ne pas affecter ni terminer la chauffe du serveur Hostinger : action refusée par l’utilisateur, priorité aux fournisseurs multiples.

# Fournisseurs VPS, DNS & IP
- [x] Ajouter 19 entrées documentées : 10 VPS, 7 DNS, 2 services IP ; distinguer intégration existante, candidat, conditions SMTP et IP routées.
- [x] Vérifier catalogue connecté, formulaire Fotbo sans création de compte, navigation Achat et téléphone sans débordement ; tests réussis.
- [ ] Valider les nouveaux raccordements avec les comptes réels : attend les accès autorisés, sans choix d’un premier fournisseur.
- [x] Auditer les API existantes, afficher leur couverture et ajouter le remplacement sécurisé des identifiants ; ne pas déclarer le formulaire Google OAuth fonctionnel.
- [x] Ajouter les accès en lecture Hostinger, Bunny DNS, ClouDNS et DigitalOcean DNS ; renforcer la vérification Cloudflare et la publication DNS contre les conflits.
- [x] Élargir à 24 services documentés avec Oracle, IONOS, Gcore Cloud/DNS et Porkbun ; vérifier les formulaires, les DNS Cloudflare réels, le téléphone et 265 tests.
- [ ] Valider Hostinger/Bunny/ClouDNS/DigitalOcean DNS réels : attend les comptes autorisés dans le formulaire ; tests automatisés uniquement pour ces nouveaux adaptateurs.
- [ ] Couverture API intégrale des fournisseurs restants : dépend des contrats API documentés et de comptes autorisés ; aucun achat automatique ni déplacement de l’IP Hostinger.

# Robustesse et confort (13 déc.)
- [x] Surveillance horaire PTR/FCrDNS et listes noires de toutes les IP, retrait automatique et alerte Telegram.
- [ ] Assistant serveur en un clic, tir d'essai en campagne, import CSV avancé, coupe-circuits par FAI, DNS secondaire : déjà partiellement présents (installateur, tests de placement, import CSV, protections FAI) ; à compléter un par un.

# Raccordement du studio — objets, images et délais
- [x] Récupérer les objets, noms et conditions sponsors ; choix déroulants et variantes IA contextualisées, vérifiés sur l’offre ThermiVest et par un appel IA réel.
- [x] Préparer les images et alt ; liens sur le suivi HTTPS confirmé, sans migration Cloudflare R2 implicite ; image réelle vérifiée dans l’aperçu et protections testées.
- [x] Ajouter x par délai appliqué à la file, en conservant les plafonds existants ; tests de lot/délai et invalidité réussis.
- [x] Vérifier tests et studio connecté, ordinateur et largeur 679 px sans débordement.

- [ ] Images sur le domaine en production : attend publication de la route images et relais VPS `/api/public/creative/*` confirmé ; pas de migration R2 ni modification DNS effectuée. Images distantes hors kits : attend des hôtes sponsors approuvés pour la liste serveur.

# Présentation du bas du studio
- [x] Regrouper audience, distribution, pays, protections, horaires et validation dans des cartes pleine largeur ; conserver les handlers et protections.
- [x] Moderniser le préflight ; vérifier les réglages et le contrôle du brouillon dans la session, ordinateur et téléphone sans débordement.

# Supabase auto-hébergé — 14 décembre
- [x] Vérifier le serveur cible et préparer des clients isolés sans repli Cloud.
- [x] Désactiver les diagnostics et variantes IA Lovable, conformément au choix sans IA.
- [x] Import annoncé terminé par le propriétaire ; API privée vérifiée : 350 offres, 3 contacts, 1 serveur, 1 compte fournisseur et 1 superadmin ; espace creative-images non vide.
- [x] Enregistrer la clé dans le formulaire sécurisé et raccorder tous les imports navigateur/serveur, sessions et Google sans repli Cloud.
- [x] Vérifier 305 tests, le refus des mauvais identifiants auprès du serveur cible, le dashboard protégé sans session et deux images publiques HTTP 200 ; compilation sans erreur.
- [ ] Validation utilisateur et publication : nouvelle connexion nécessaire ; agents et tâches planifiées à vérifier après publication sur les données auto-hébergées.

# HappyDeliver — 15 décembre
- [x] Moderniser les résultats en cartes explicatives pleine largeur ; affichage ordinateur/téléphone vérifié sur un rapport de démonstration isolé, sans débordement. Rapport réel connecté toujours à vérifier avec le propriétaire.
- [x] Enregistrer les paramètres serveur dans le formulaire sécurisé et confirmer l’API Basic.
- [x] Raccorder le Lab et la sonde, sans modifier Supabase ni les envois.
- [x] Vérifier le client réel : santé, adresses distinctes, état pending et accès sans clé refusé ; tests du contrat et du score.
- [ ] Vérifier le Lab connecté et la réception SMTP complète : attend connexion auto-hébergée du propriétaire et email réel ; navigateur de contrôle redirigé vers Connexion.

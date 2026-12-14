# Migration vers Supabase auto-hébergé

## État vérifié le 14 décembre 2026

- Cible : https://supabase.priviway.com ; clé publique fournie par le propriétaire.
- `/auth/v1/health` répond HTTP 200 (GoTrue v2.199.0).
- L'API privée répond : 350 offres, 3 contacts, 0 campagnes, 1 serveur, 1 compte fournisseur et 1 rôle superadmin. Au moins un utilisateur est présent dans Auth. Ces vérifications ne prouvent pas l'exhaustivité de l'import.
- Les deux fonctions d'IA du site sont désactivées : aucun appel ni analyse inventée.
- Les imports actifs navigateur, serveur et authentification utilisent `src/lib/self-hosted-supabase*` et `self-hosted-auth*`, sans repli Cloud. Les fichiers générés Cloud et leurs types restent intacts, mais leurs clients ne sont plus importés par l'application.
- La clé serveur privée a été enregistrée dans le formulaire sécurisé et validée sur l'instance cible. Le fichier reçu n'est pas copié dans le projet et aucun secret n'est conservé dans le code.
- Les sessions utilisent une clé de stockage distincte : une nouvelle connexion est nécessaire. Les jetons sont vérifiés via Auth auto-hébergé, puis les lectures ordinaires restent soumises aux permissions de cet utilisateur.
- Le bucket privé `creative-images` existe et n'est pas vide ; deux images référencées répondent HTTP 200 (JPEG/PNG) via la route publique du site dans l'aperçu.
- Le navigateur vérifie le refus des identifiants invalides auprès du serveur cible et la protection du dashboard sans session, sans appel Cloud. Aucune connexion valide au compte du propriétaire n'a été testée.
- Google appelle désormais directement Auth auto-hébergé, sans broker Lovable ; son activation et les URL de retour restent à vérifier sur le serveur.

## Export complet obligatoire

Dans Lovable : **More → Database → Manage → Settings → Export data**. Dans la carte Database : Export, puis Start export. Télécharger depuis le lien reçu par email ou More → Storage.

Cet export comprend la structure, les données et les comptes utilisateurs avec les empreintes des mots de passe. Il ne contient pas les fichiers de stockage, les secrets, les réglages des fournisseurs de connexion ni leurs clés. Télécharger les fichiers depuis **More → Storage** séparément. Ne pas supprimer Cloud avant validation de la migration.

## Archive SQL jointe

L'archive de migrations est seulement une référence de structure pour un Supabase neuf, pas l'export des données en cours. Elle contient les migrations 0000 à 0043 dans leur ordre. Les scripts pending-codex ne sont pas à rejouer en plus : ils sont consolidés dans les migrations de compatibilité. Ne pas appliquer ces migrations sur une base où l'export complet a déjà restauré la structure.

## Ordre de migration

1. Sauvegarder/exporter la source ; préparer la destination Supabase et faire une sauvegarde de sa base si elle contient déjà des données.
2. Importer l'export complet avec les outils PostgreSQL d'administration du serveur. Le format réel de l'export doit être inspecté avant de choisir la commande d'import. Aucun import n'a été effectué ici.
3. Vérifier les schémas public/auth, les profils, user_roles, politiques RLS, fonctions RPC et permissions des rôles anon/authenticated/service_role. Ne pas supprimer les protections pour débloquer l'import.
4. Télécharger/transférer les fichiers de stockage séparément, en conservant chemins et confidentialité des buckets (dont creative-images et suppression snapshots). Ne pas rendre tous les fichiers publics.
5. Configurer la clé privée auto-hébergée dans le secret `SELF_HOSTED_SUPABASE_SERVICE_ROLE_KEY`. Jamais de préfixe VITE_ pour cette clé. Configurer les autres secrets nécessaires sans les inclure dans l'archive.
6. Remplacer ensemble les imports du client navigateur, du client administrateur, du middleware d'authentification et de l'attacheur de session dans le code non généré. Conserver les types générés existants comme contrat jusqu'à comparaison avec le schéma restauré. Ne pas éditer `.env` ou `src/integrations/supabase/*` gérés par la plateforme.
7. Sessions : utiliser un stockage distinct de Cloud, valider les jetons auprès du serveur auto-hébergé et préserver les contrôles superadmin/worker. Google doit utiliser OAuth directement sur Supabase auto-hébergé, pas le broker Lovable ; configurer Google et les URL de retour sur le serveur avant essai.
8. Reconfigurer les tâches planifiées sur le serveur avec un secret dédié et garder les vérifications de leurs appels. Vérifier les contrats agents/VPS et leurs jetons sans envoyer de campagne.
9. Tester connexion, profils/permissions, catalogue sponsor, campagnes, images, suppression et réception d'événements. Puis publier la bascule et comparer les totaux.
10. Cloud reste conservé jusqu'à confirmation de la copie et validation. Sa suppression est une action séparée, destructive, non effectuée ici.

## En attente

Connexion du propriétaire, comparaison complète avec sa sauvegarde, validation des rôles utilisateur, configuration Google/URL de retour et tâches planifiées sur son serveur, puis publication et vérification des agents VPS. Les appels planifiés existants conservent leur vérification de signature ; aucun envoi ni déploiement VPS n'a été déclenché. L'IA reste désactivée jusqu'à un nouveau choix explicite du propriétaire. Supabase seul n'héberge pas un modèle d'IA.

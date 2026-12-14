# Migration vers Supabase auto-hébergé

## État vérifié le 14 décembre 2026

- Cible : https://supabase.priviway.com ; clé publique fournie par le propriétaire.
- `/auth/v1/health` répond HTTP 200 (GoTrue v2.199.0).
- `/rest/v1/sponsor_offers?select=id&limit=0` répond PGRST205 : table absente du cache du schéma. Cela ne prouve pas que toutes les autres tables sont absentes.
- Les deux fonctions d'IA du site sont désactivées : aucun appel ni analyse inventée.
- Les clients auto-hébergés sont préparés dans `src/lib/self-hosted-supabase*`, sans repli Cloud. Ils ne remplacent PAS encore les clients actifs.
- La clé serveur privée auto-hébergée est requise. La demande sécurisée a été refusée ; aucune clé privée fournie.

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

Export complet, import sur la cible, fichiers, clé privée, reconfiguration des connexions et tâches, puis raccordement et validation. L'IA reste désactivée jusqu'à un nouveau choix explicite du propriétaire. Supabase seul n'héberge pas un modèle d'IA.

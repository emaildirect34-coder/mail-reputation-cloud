# HappyDeliver privé — Lab du site

Le service du propriétaire à https://mailtest.priviway.com est raccordé au Lab existant, sans migration, modification de table ou conservation des rapports dans Supabase. Aucune installation VPS n’est effectuée depuis le site.

## Utilisation

1. Se connecter au site avec le compte sur l’instance auto-hébergée.
2. Ouvrir Mail-Tester & DNS Lab, puis Nouvelle adresse de test.
3. Envoyer un vrai email depuis le système à tester vers cette adresse.
4. Cliquer sur Voir le résultat. Tant que le service indique `pending`, aucun rapport n’est récupéré. L’état `analyzed` déclenche la lecture du rapport.
5. Adresse et rapport expirent après 24 heures. Créer une nouvelle adresse pour le test suivant.

## Contrat vérifié

- Secrets serveur `MAILTESTER_URL` et `MAILTESTER_KEY`, saisis dans le formulaire sécurisé.
- HTTP Basic, utilisateur `api`, clé comme mot de passe ; jamais transmise au navigateur.
- POST `/api/test` : création (HTTP 201), `id`, `email`, `status`.
- GET `/api/test/{id}` : `pending` ou `analyzed`.
- GET `/api/report/{id}` : rapport natif (absent tant que le message n’a pas été analysé).
- GET `/api/status` : sonde de santé, état `healthy`.
- Hôte fixe HTTPS, aucune redirection, réponse limitée à 2 Mio, délai maximal 20 s.
- Les fonctions du Lab restent protégées par session et droit d’accès Lab.

## Rapport

Le score HappyDeliver natif 0–100 est affiché également sur 10 par division par 10, avec la classe native A+ à F. Les catégories sont affichées telles que le service les rapporte ; un contrôle absent reste non mesuré, notamment l’antivirus. Pas de score fabriqué ni d’estimation de placement Gmail.

Références de format : https://github.com/happyDomain/happydeliver/blob/master/api/schemas.yaml et https://github.com/happyDomain/happydeliver/blob/master/README.md.

## Placement distinct

HappyDeliver ne fournit pas les anciennes routes `/api/v1/placement` ou la gestion des boîtes témoins IMAP. Ces appels sont déclarés non configurés sans les transmettre au VPS. Cela ne modifie pas les protections d’envoi et ne valide aucun contrôle de placement. Le module de placement nécessite toujours un service séparé compatible avec son contrat.

## Vérifications et limites

Création réelle d’adresses distinctes, état pending, sonde healthy et refus sans clé vérifiés depuis cette session ; aucun email envoyé. Les tests automatisés couvrent également les réponses analyzed/rapport, expirations, score, origine, taille et séparation du placement. La réception SMTP d’un email du site et l’affichage connecté du rapport complet nécessitent la connexion auto-hébergée du propriétaire et un vrai email de test. Publication nécessaire pour mettre à jour le site public et ses paramètres serveur.

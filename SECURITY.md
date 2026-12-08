# Sécurité de Spark

## Périmètre actuel

Authentification mono-utilisateur par passkeys, Node.js en processus unique, fichiers locaux privés. Le terminal et le monitoring ne sont pas encore implémentés. Le code n'a pas fait l'objet d'un audit de sécurité indépendant.

Les dépendances directes sont fixées à leurs versions stables vérifiées le 8 décembre 2026. Node 26.14.0 est la version LTS utilisée pour les tests. SimpleWebAuthn serveur 14.1.0 et navigateur 14.0.0 ont des numéros distincts : il s'agit bien de leurs versions stables respectives.

Avant une mise à jour ou un déploiement :

```sh
pnpm outdated
pnpm audit
pnpm test
pnpm build
```

Rechercher aussi les annonces de sécurité Node.js : l'audit npm n'analyse pas le runtime, le noyau Linux, le reverse proxy ou la configuration réseau. Ne pas adopter une préversion pour obtenir un numéro supérieur.

## Limites et modèle de menace

- Une passkey résiste au phishing par domaine ; elle ne protège pas un navigateur compromis, une session volée, un compte de synchronisation compromis ou un serveur déjà contrôlé.
- Les invitations sont des autorisations temporaires de créer une passkey. Tout détenteur peut les utiliser pendant leur validité. Leur création est réservée au CLI administratif ou à une session récemment vérifiée.
- Un accès SSH ou écriture au répertoire de données permet la récupération du compte ; c'est un accès administrateur de confiance.
- Les sessions en mémoire sont révoquées au redémarrage. Elles ne conviennent pas à plusieurs instances derrière un répartiteur.
- Les fichiers de clés publiques ne contiennent pas les clés privées, mais leur intégrité est critique : protéger permissions et sauvegardes.
- La limite de débit globale réduit les essais automatisés, mais n'est pas une protection complète contre les attaques par déni de service.
- Pas de mots de passe, SMS, emails ou comptes tiers comme contournement de la passkey.

Les tests automatisés couvrent de vrais messages WebAuthn signés, les mauvais domaines/RP, signatures invalides, absence de vérification utilisateur, expiration et rejeu, invitation et récupération, révocation, limite de débit et cookies. Ils ne remplacent pas un essai du navigateur et des appareils Mac/Android réels.

## Prochaine étape : terminal

Avant d'exposer un shell : compte Linux dédié sans privilèges automatiques, contrôle de session et d'origine à l'upgrade WebSocket, validation récente, expiration pendant la connexion, fermeture des sockets/processus lors d'une révocation, limites de ressources et tests de refus. Un shell partageant les droits du compte de service peut lire ses fichiers : décider explicitement de l'isolation du shell avant déploiement.

## Signaler un problème

Ne pas publier de secrets ni d'exploit visant le VPS dans une issue publique. Utiliser le signalement privé GitHub si activé ; sinon contacter le propriétaire en privé.

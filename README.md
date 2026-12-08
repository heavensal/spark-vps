# Spark VPS

Interface personnelle, légère et évolutive pour superviser un VPS et y ouvrir un terminal sécurisé. React + TypeScript + Tailwind CSS côté navigateur, Node.js + SimpleWebAuthn côté serveur. Un seul processus serveur, aucune base externe.

## État

**Implémenté** : enregistrement initial par invitation administrative, connexion par passkey, ajout d'une passkey locale ou d'un autre appareil, révocation des passkeys et sessions, récupération via une commande administrative.

**À venir** : terminal, métriques et déploiement HTTPS sur le VPS. Aucun shell n'est exposé par cette version. Les tests utilisent de vraies signatures cryptographiques synthétiques ; la validation avec les appareils physiques reste nécessaire.

## Développer

Node.js **26.14.0 LTS**, pnpm **12.26.0**. Versions fixées dans `.node-version`, `.nvmrc` et `package.json` ; toutes les dépendances directes sont fixées et `pnpm-lock.yaml` verrouille l'arbre complet.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Dans un deuxième terminal, depuis le même dossier :

```sh
pnpm dev:server
```

Ouvrir **http://localhost:5173** (pas l'adresse IP). Vite transmet `/api` à Node sur `127.0.0.1:3000`. Pour créer la première passkey, dans un troisième terminal :

```sh
pnpm enroll
```

Ouvrir le lien privé affiché, donner un nom à la passkey, puis valider dans le navigateur. Ce lien expire après cinq minutes et autorise un seul enregistrement. Aucun secret n'est affiché dans les logs HTTP : le jeton est placé dans le fragment de l'URL et retiré de la barre d'adresse dès le chargement. Ne pas partager le lien avec un tiers.

Pour le Samsung, l'accès doit se faire via un domaine HTTPS : le `localhost` du téléphone n'est pas celui du Mac. Une passkey créée pour `localhost` ne fonctionne pas sur `spark.1344.fr` ; il faudra enregistrer une passkey pour le domaine de production.

## Ajouter un autre appareil

Depuis une session connectée, sélectionner **Autoriser un autre appareil**, valider à nouveau une passkey, puis ouvrir le lien temporaire sur l'autre appareil. Le détenteur de ce lien peut ajouter une passkey : le transmettre uniquement à son propre appareil, par un canal privé. Une seule invitation est active à la fois. Elle expire après cinq minutes, est invalidée si la session émettrice est révoquée ou expire, et ne fonctionne plus après un redémarrage du serveur.

Il est aussi possible de se connecter sur l'autre appareil en utilisant une passkey existante via les options proposées par le navigateur, puis d'ajouter une passkey sur place. Spark ne synchronise pas les clés privées ; cette fonction dépend du gestionnaire Apple, Google ou autre.

## Compiler et lancer

```sh
pnpm test
pnpm build
# Pour essayer la version compilée en local :
SPARK_ORIGIN=http://localhost:3000 pnpm start
```

La production doit définir `NODE_ENV=production`, `SPARK_ORIGIN=https://spark.1344.fr` et un `SPARK_DATA_DIR` persistant accessible uniquement au compte de service. Servir derrière HTTPS ; Node reste lié à localhost par défaut. Le CLI administratif doit utiliser exactement le même répertoire de données et la même origine, sous le compte de service. Après compilation, il peut être lancé avec `node dist/server/enroll.js`, sans dépendances de développement.

Les variables d'environnement doivent être exportées ; `.env.example` n'est pas chargé automatiquement. Il faut un seul processus Spark par répertoire de données (pas de cluster ni de multiples réplicas).

## Récupération par SSH

En cas de perte de toutes les passkeys, depuis un terminal autorisé sur le serveur et avec sa configuration :

```sh
node dist/server/enroll.js --recover
```

Cette commande émet une nouvelle invitation privée. **La validation de la nouvelle passkey supprime toutes les anciennes passkeys et révoque toutes les sessions.** Les anciens accès restent valides jusqu'à cette validation. Pour une révocation d'urgence immédiate, arrêter le service. Conserver et protéger un accès SSH indépendant de Spark.

## Sécurité

- WebAuthn : origine et RP ID exacts, vérification de l'utilisateur obligatoire, défis de cinq minutes, liés au navigateur et consommés même en cas d'échec.
- Aucun mot de passe, aucune inscription publique, aucune clé privée stockée par Spark.
- Cookies HttpOnly, SameSite=Strict, et Secure avec préfixe `__Host-` en HTTPS. Pas de token de session dans localStorage.
- Sessions en mémoire : 30 minutes d'inactivité, huit heures au maximum ; redémarrer le service les révoque toutes.
- Ajouter/révoquer une passkey ou une session exige une vérification récente ; l'interface demande à nouveau une validation.
- Origine des POST contrôlée, JSON uniquement, corps limité, pas de CORS permissif ni d'iframe.
- Limite globale de 60 mutations par minute, adaptée à un propriétaire unique ; les en-têtes d'IP du client ne permettent pas de la contourner. Un attaquant peut épuiser temporairement cette limite : une protection réseau supplémentaire reste utile.
- Données persistées atomiquement dans `data/`, fichiers en mode 0600, répertoire créé en mode 0700. Les données existantes doivent aussi conserver ces permissions. Sauvegarder ce répertoire de façon privée.

`pnpm audit` vérifie les avis de sécurité connus, pas l'absence de toute vulnérabilité. Voir [SECURITY.md](SECURITY.md) pour le périmètre et les limites.

## Modifier l'interface

- `src/styles/theme.css` : couleurs et typographie communes.
- `src/components/ui/SparkAvatar.tsx` : visuel Spark partagé.
- `src/App.tsx` : parcours passkey et gestion des accès.
- `src/components/dashboard/` : composants disponibles pour le futur dashboard.
- `server/auth.ts` : contrôles d'accès ; `server/store.ts` : persistance mono-utilisateur.
- `tests/auth.test.ts` : signatures WebAuthn de test et scénarios de refus.

Le dépôt est public. Ne jamais y ajouter une invitation d'enregistrement, les fichiers de `data/`, une clé SSH, un cookie ou une configuration de production contenant des secrets.

# Spark VPS

Une interface personnelle, légère et évolutive pour superviser un VPS et y ouvrir un terminal sécurisé. Identité visuelle inspirée d'un moniteur à l'œil bleu.

## État du projet

Socle initial : React, TypeScript, Tailwind CSS et Vite côté navigateur ; serveur HTTP Node.js en TypeScript. La page initiale présente le projet et le serveur expose uniquement `/api/health` et les fichiers compilés.

**L'authentification, le terminal et les métriques ne sont pas encore implémentés. Cette version n'est pas déployée sur le VPS.**

## Développer

Prérequis : Node.js >= 22.12 et pnpm (version fixée dans `package.json`).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Dans un deuxième terminal, lancer `pnpm dev:server` pour l'API locale. Vite transmet `/api` au port 3000. Le fichier `.env.example` documente les variables ; il n'est pas chargé automatiquement.

## Compiler et lancer

```sh
pnpm build
pnpm start
```

Le serveur écoute sur `127.0.0.1:3000` par défaut. Les variables `HOST` et `PORT` permettent de changer l'écoute. En production, un seul processus Node sert l'interface compilée et l'API ; Vite n'y tourne pas.

## Modifier le design

- `src/theme.css` : couleurs et typographie, exposées comme classes Tailwind.
- `src/App.tsx` : première interface responsive, sans métriques simulées.
- `server/index.ts` : serveur HTTP minimal.

## Prochains jalons

1. Authentification mono-utilisateur, mot de passe haché, limitation des tentatives et sessions révocables.
2. Terminal xterm.js relié à un pseudo-terminal, sous un compte Linux dédié.
3. Vérification des sessions et de l'origine des WebSockets, fermeture à l'expiration et à la déconnexion.
4. Mesures CPU/RAM/disque, historique borné en mémoire et collecte raisonnable.
5. Déploiement HTTPS derrière le reverse proxy du VPS, puis mesures de consommation réelles.

Le critère de réussite principal : connexion → commande dans un vrai terminal → déconnexion coupant l'accès. Les API privées et le terminal doivent refuser tout visiteur non authentifié.

## Configuration et confidentialité

Le dépôt est destiné à être public. Ne jamais y placer de mot de passe, clé SSH, cookie de session, données de production ou configuration contenant des secrets. `.env`, `data/` et les clés privées sont ignorés par Git. Une configuration locale ignorée ne suffit pas à rendre une application sécurisée : les contrôles d'accès seront vérifiés avant tout déploiement du terminal.

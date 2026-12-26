# AGENTS.md - Site de tournoi d'échecs (poules + phase finale)

Ce fichier dirige l'agent de code. Lis-le en entier avant d'écrire du code. Respecte l'ordre des étapes de la section 10 et attends ma validation à la fin de chaque étape.

## 1. Objectif

Un site web qui organise et gère automatiquement un tournoi d'échecs joué sur Lichess.

- Le site gère les inscriptions, les poules, les appariements, le classement et l'arbre final.
- Lichess fournit l'échiquier. Le site crée chaque partie via l'API et lit le résultat automatiquement.
- Aucun résultat n'est saisi à la main, sauf correction par l'organisateur.

## 2. Stack imposée

- Next.js (App Router) avec TypeScript.
- Déploiement sur Vercel.
- Base de données : Postgres (Neon, via la Marketplace Vercel) avec Drizzle ORM ou Prisma.
- Style : Tailwind CSS. Interface sobre, lisible sur mobile.
- Aucune dépendance inutile. Pas de client Lichess tiers : utilise `fetch` directement.

Contrainte Vercel : le code tourne en fonctions serverless. Pas de processus long, pas de flux Lichess maintenu ouvert, pas d'état en mémoire. Tout l'état est en base.

## 3. Règles du tournoi

### 3.1 Paramètres de création (saisis par l'organisateur)

- Nombre de joueurs N : obligatoirement pair. Refuser un nombre impair avec un message clair.
- Nombre de poules G.
- Nombre de qualifiés par poule Q (valeur par défaut 2, à confirmer avec moi).
- Cadence des parties de poule et de phase finale (minutes + incrément).
- Cadence de l'Armageddon.

Validations :

- N pair, G divise raisonnablement N. Si N n'est pas divisible par G, répartir au plus équitablement (tailles de poules différant d'au plus 1) et afficher un avertissement.
- G x Q doit être une puissance de 2 (2, 4, 8, 16). Sinon refuser.
- Exemples : 20 joueurs en 2 poules de 10, ou 4 poules de 5.

### 3.2 Inscription

- Chaque joueur fournit son nom affiché et son identifiant Lichess.
- Vérifier que le compte Lichess existe (`GET https://lichess.org/api/user/{username}`). Refuser sinon.
- Un identifiant Lichess ne peut être inscrit qu'une fois.
- Les inscriptions se ferment quand l'organisateur lance le tournoi.

### 3.3 Phase de poules

- Tirage aléatoire des joueurs dans les poules, fait une seule fois, côté serveur, et enregistré en base.
- Chaque joueur affronte tous les autres de sa poule une fois (round-robin).
- Barème : victoire 3 points, nulle 1 point, défaite 0 point.
- Départage dans l'ordre : points, confrontation directe, nombre de victoires, décision de l'organisateur (tirage ou match de barrage).
- Les matchs sont organisés en journées (match n°1, n°2, n°3...). Pour une poule de k joueurs, chaque joueur joue une fois par journée (un joueur se repose si k est impair).
- Quand l'organisateur ouvre une journée (ou automatiquement quand la précédente est terminée), le site crée tous les défis Lichess de cette journée en même temps et les affiche publiquement.
- Chaque match affiche : "Phase des poules - Match n°X", les deux joueurs (Blancs/Noirs), le statut (à jouer, en cours, terminé) et un bouton avec le lien Lichess. Quand le match est terminé, le bouton est remplacé par le score.
- Le lien ne fonctionne que pour les deux comptes Lichess prévus (paramètre `users`). Un autre joueur qui clique ne peut pas lancer la partie.
- La fenêtre de jeu d'une journée est fixée par l'organisateur et sert à calculer `expiresAt` des défis.
- La couleur : le premier pseudo de la liste `users` reçoit les Blancs. Alterner de façon équitable.

### 3.4 Phase finale (élimination directe)

- Les qualifiés de chaque poule alimentent l'arbre : quarts, demies, finale (selon G x Q).
- Affichage : un grand arbre d'élimination style tournoi de football, mis à jour automatiquement. Chaque confrontation montre les deux joueurs, le score de la série et les liens Lichess des parties à jouer. Les joueurs éliminés sont listés en bas de page.
- Les liens des 3 parties d'une confrontation sont créés au fur et à mesure (la partie suivante seulement quand la précédente est terminée), pour respecter l'arrêt anticipé.
- Placement croisé : le premier d'une poule affronte le deuxième d'une autre poule. Deux joueurs de la même poule ne se rencontrent pas avant la finale quand c'est possible.
- Chaque confrontation se joue en 3 parties, avec alternance des couleurs (parties 1 et 3 : couleurs inversées par rapport à la partie 2).
- Score d'une partie : victoire 1, nulle 0,5, défaite 0.
- Arrêt anticipé : dès qu'un joueur ne peut plus être rattrapé, la confrontation est terminée et les parties restantes sont annulées.
- Après 3 parties, le plus haut score gagne.
- Égalité après 3 parties : Armageddon (blitz). Lichess ne gère pas deux temps différents selon la couleur. Joue donc une partie de blitz normale à cadence égale. Règle appliquée par le site : en cas de nulle, les Noirs gagnent. Couleur tirée au sort côté serveur.
- À confirmer avec moi : la nulle compte 0,5 dans la série de 3 parties.

## 4. Intégration Lichess

Référence officielle : https://lichess.org/api . Vérifie chaque endpoint dans cette documentation avant de l'utiliser. Ne devine pas les paramètres.

### 4.1 Authentification

- Un seul jeton d'API, celui de l'organisateur, stocké dans la variable d'environnement `LICHESS_API_TOKEN` (jamais dans le code, jamais côté client, jamais dans les logs).
- Envoi : en-tête `Authorization: Bearer <token>`.
- Les joueurs n'ont pas besoin de jeton. Ils se connectent simplement à leur compte Lichess dans leur navigateur.

### 4.2 Création d'une partie

- Endpoint : `POST https://lichess.org/api/challenge/open`.
- Corps en `application/x-www-form-urlencoded`.
- Paramètres utiles :
  - `users` : deux identifiants séparés par une virgule, `Blancs,Noirs`. Seuls ces deux joueurs peuvent rejoindre.
  - `clock.limit` (secondes) et `clock.increment` (secondes).
  - `rated` : `false` par défaut pour le tournoi.
  - `expiresAt` : horodatage en millisecondes. Le défaut est 24 h.
  - `name` : libellé du match.
  - `rules` : par exemple `noAbort,noRematch,noGiveTime,noClaimWin,noEarlyDraw`. À vérifier dans la doc avant de choisir.
- La réponse contient l'identifiant de la partie et l'URL à donner aux joueurs. Enregistre les deux en base.
- L'identifiant du défi est aussi l'identifiant de la partie une fois jouée.

### 4.3 Lecture des résultats

- Pour une partie : `GET https://lichess.org/game/export/{gameId}` avec l'en-tête `Accept: application/json`.
- Pour plusieurs parties à la fois : `POST https://lichess.org/api/games/export/_ids` avec les identifiants séparés par des virgules (limite à vérifier dans la doc). Préférer cet appel groupé.
- Champs à lire : `status` (created, started, mate, resign, stalemate, draw, outoftime, timeout...) et `winner` (`white` ou `black`, absent en cas de nulle).
- Une partie est terminée seulement si `status` n'est ni `created` ni `started`.
- Convertir `winner` en identifiant joueur via la couleur enregistrée en base.

### 4.4 Synchronisation sur Vercel

Le plan gratuit limite les tâches planifiées (Vercel Cron). Ne compte pas sur un cron fréquent. Mets en place :

- Une route `POST /api/sync` qui interroge Lichess pour toutes les parties en cours et met la base à jour. Elle est idempotente.
- Un appel automatique à cette route quand quelqu'un ouvre la page du tournoi, avec un délai minimal de 15 secondes entre deux synchronisations (verrou en base).
- Un bouton "Actualiser" pour l'organisateur.
- Un cron Vercel quotidien en filet de sécurité, si le plan le permet.
- Respecter les limites de débit de Lichess : si HTTP 429, attendre au moins une minute avant de réessayer. Envoyer les requêtes une par une, jamais en parallèle massif.

## 5. Modèle de données (minimum)

- `tournament` : id, nom, statut (inscriptions, poules, phase_finale, termine), N, G, Q, cadences, dates.
- `player` : id, tournament_id, nom affiché, lichess_username, group_id.
- `group` : id, tournament_id, nom (A, B, C...).
- `match` : id, tournament_id, phase (poule, quart, demi, finale, armageddon), group_id (nullable), round, player_a, player_b, statut, vainqueur.
- `game` : id, match_id, numéro, white_player, black_player, lichess_game_id, lichess_url, statut, résultat (white, black, draw), expires_at.
- `standing` : calculé à partir des parties terminées, jamais saisi à la main.
- `audit_log` : toute correction manuelle de l'organisateur.

## 6. Pages

- `/` : liste des tournois.
- `/t/[id]` : vue publique. Poules, classements, arbre final, prochains matchs. Aucune connexion requise.
- `/t/[id]/inscription` : formulaire d'inscription.
- `/t/[id]/matchs` : tous les matchs de la journée en cours (ou de la phase finale) avec le lien Lichess de chacun. Gabarit très lisible, un bloc par match. Page publique, rafraîchie automatiquement.
- `/t/[id]/joueur/[username]` : ma poule, mes adversaires, mes matchs et le lien de ma prochaine partie.
- Aucune connexion gérée par le site pour les joueurs. La connexion se fait sur Lichess.
- `/admin` : création du tournoi, lancement du tirage, lancement de la phase finale, corrections, actualisation. Protégé par un mot de passe (variable `ADMIN_PASSWORD`) et un cookie de session signé.

## 7. Sécurité

- Le jeton Lichess n'est utilisé que dans le code serveur.
- Valider toutes les entrées côté serveur (Zod).
- Protéger toutes les routes d'écriture (admin) par authentification.
- Les liens de partie sont publics sur le site, car chaque lien est restreint aux deux comptes Lichess concernés via `users`. À vérifier au prototype (étape 2) : un troisième compte Lichess qui ouvre le lien doit être refusé. Si ce n'est pas le cas, arrêter et me prévenir avant de continuer.
- Limiter le débit des inscriptions pour éviter le spam.

## 8. Variables d'environnement

- `DATABASE_URL`
- `LICHESS_API_TOKEN`
- `ADMIN_PASSWORD`
- `SESSION_SECRET`
- Fournir un fichier `.env.example` sans aucune valeur réelle.

## 9. Conventions

- Code et commentaires en français pour les libellés visibles, noms de variables en anglais.
- Fonctions courtes. Logique métier (poules, classement, arbre) isolée dans `lib/` et couverte par des tests unitaires.
- Tests obligatoires pour : tirage des poules, calendrier round-robin, classement avec départage, calcul de l'arbre, règle des 3 parties et de l'Armageddon.
- Jamais de secret dans le dépôt.
- Si une règle de ce fichier est ambiguë, pose-moi la question au lieu de choisir seul.

## 10. Plan par étapes (valider chaque étape avant la suivante)

1. Initialiser le projet, la base et le déploiement Vercel. Page d'accueil minimale.
2. Prototype Lichess : créer un défi entre deux comptes de test avec `users`, jouer la partie, lire le résultat. Valider que les couleurs, le lien et la lecture du résultat fonctionnent. Ne pas continuer sans ma validation.
3. Création du tournoi et inscriptions avec vérification du pseudo Lichess.
4. Tirage aléatoire des poules et affichage public.
5. Calendrier round-robin, création des parties Lichess, lecture des résultats, classement.
6. Génération de l'arbre final à partir des qualifiés.
7. Séries de 3 parties, arrêt anticipé, Armageddon.
8. Page joueur, administration, corrections, journal d'audit.
9. Tests de bout en bout avec 8 puis 20 joueurs fictifs, puis finitions.

## 11. À ne pas faire

- Ne pas saisir ni inventer de résultats.
- Ne pas stocker d'état en mémoire serveur.
- Ne pas appeler l'API Lichess depuis le navigateur.
- Ne pas utiliser de couleurs vives ni d'effets inutiles : interface sobre.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

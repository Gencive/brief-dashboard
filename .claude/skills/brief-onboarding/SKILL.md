---
name: brief-onboarding
description: Installe le Brief sur la machine d'une personne et l'adapte à son métier - prérequis, entretien court, config, vues, connecteurs, Tailscale, sauvegarde. Déclencheurs - "installe-moi le Brief", "installe le Brief", "onboarding Brief", "configure mon Brief", "adapte le Brief à mon métier", "set up Brief".
---

# Installer et adapter le Brief pour une personne

Tu installes pour quelqu'un qui n'est pas forcément développeur. Une étape à la fois, une question à la fois, pas de
jargon. Vérifie chaque étape avant la suivante. Lis `CLAUDE.md` à la racine avant de commencer (les trois couches).

**Dans Docker ou sur Linux** (`uname` ne répond pas `Darwin`) : c'est un essai. Le serveur tourne déjà (c'est le
conteneur qui le lance), donc saute `brew`, l'étape 6 (service) et l'étape 7 (téléphone). Après avoir écrit
`config.json`, dis à la personne de relancer le conteneur (`docker compose restart brief`). Voir `docs/docker.md`.

## 1. Expliquer en trois phrases, avant toute commande

Le Brief est une page sur ton Mac qui liste ce que tu as à faire. Des petits scripts surveillent tes outils sans rien
coûter, et tu lances un agent Claude sur une tâche d'un clic. Rien ne part en ton nom (Slack, mail) sans que tu
valides.

## 2. Prérequis (vérifie, installe ce qui manque avec son accord)

- macOS, `git`, `node` 20 ou plus (`brew install node`), Claude Code connecté (`claude --version`).
- `gh auth status` : sert au dépôt de sauvegarde privé (et aux pull requests pour les devs). Sinon `brew install gh`, puis `gh auth login`.
- Le dépôt dans `~/Documents/brief-dashboard`. S'il existe déjà : `git pull`, ne le reclone pas.
- Elle a déjà un Brief sur une autre machine ? `git clone <son dépôt de données> ~/.brief`, `node runner/update.js restore`,
  puis passe directement à l'étape 6.

## 3. Entretien : comprendre son rôle et son besoin (le cœur de l'onboarding)

Pose ces questions une par une, reformule, et note les réponses :
1. Ton prénom, ton rôle, ton équipe.
2. Une journée type : tu ouvres quels outils en premier ? (Slack, mail, Jira, Zendesk, Figma, tableur…)
3. Qu'est-ce que tu surveilles et que tu aimerais ne plus aller vérifier toi-même ? (file de tickets, avis, factures, builds…)
4. Qu'est-ce que tu aimerais déléguer à un agent ? Qu'est-ce qu'il ne doit jamais faire seul ?
5. Tes tâches se rangent dans quels grands sujets ? (deviennent ses périmètres)
6. Tu veux le Brief sur ton téléphone ?

N'invente pas : si une réponse manque, redemande. Ne recopie pas la config d'un dev pour quelqu'un du support.

## 4. Écrire sa couche personnelle (`~/.brief`)

`~/.brief` est créé depuis le gabarit dès que le runner est chargé (`node runner/update.js smoke` suffit). Puis :
- `config.json` : `user`, `scopes` (ses sujets, le premier est celui par défaut), `slackWorkspace`, `jobs` (le collecteur
  `inbox` convient à tout le monde ; n'ajoute un collecteur métier que si elle le demande), `agentRules` (ce qu'un
  agent ne doit jamais faire seul, question 4), `github.repos` vide si elle ne code pas.
- **Son accueil** : c'est l'écran qu'elle verra chaque matin, il doit parler de SON métier, pas de celui d'un dev.
  Compose-le avec `ui.stats` (ses 2 à 4 chiffres clés : des `Brief.stat` à elle, plus `board` et `agents` s'ils lui servent)
  et `ui.today` (ses cartes `Brief.card` en premier, puis les blocs du cœur utiles : `inbox`, `focus`, `agenda`).
  Retire tout ce qu'elle n'a pas cité. Modèle complet : `examples/views/disque.js`.
- `ui.menu` : seulement les entrées utiles à son métier. Quelqu'un qui ne code pas n'a pas besoin de `code` ni
  d'`android` : par exemple `["today", "board", "<sa vue>", "agents", "journal"]`. `ui.home` : la vue qu'elle veut voir en arrivant.
- `memoire/profil.md` et `memoire/ton.md` : ce que l'entretien t'a appris, en quelques lignes. Pour le ton, demande-lui
  deux ou trois messages qu'elle a vraiment écrits ; si elle n'en donne pas, laisse `ton.md` tel quel (le Brief
  l'apprendra de ses corrections).
- Ids du cœur : menu `today` (Aujourd'hui), `board` (Tâches), `agents`, `code` (chantiers et pull requests), `android`
  (métriques d'app), `journal` (semaine et meetings) ; tuiles `board`, `agents`, `prs`, `android` ; blocs `inbox` (messages
  à répondre, demande le collecteur `inbox` dans `jobs`), `focus` (ce qui t'attend), `digest`, `agenda`. Sa vue doit être
  dans `ui.menu` pour apparaître. `ui.stats` et `ui.today` remplacent les listes par défaut : cite tout ce qu'elle garde.
- Une carte va dans la colonne large par défaut ; `side: true` pour une petite carte de rappel dans la colonne de droite.
- Pour ce qu'elle surveille le plus (question 3) : le réflexe qui relève les données dans `reflexes/`, puis dans
  `views/` la tuile, la carte d'accueil et l'écran de détail qui les montrent, et dans `actions/` le bouton s'il en
  faut un (modèles : `examples/`). Tant que l'accès à son outil n'est pas branché, le réflexe rend des données vides
  et la carte le dit (« à brancher : … ») : n'invente jamais de chiffres. Un réflexe ne lance jamais de modèle : il lit, compare, et alerte seulement
  quand quelque chose change. S'il faut un jeton d'API : trousseau macOS (`security add-generic-password`), jamais dans un fichier.

Si son besoin ne tient pas dans `~/.brief`, tu peux retoucher le cœur chez elle : règles dans `CLAUDE.md` (couche 3).

## 5. Connecteurs (MCP)

`claude mcp list` montre ce qui est branché. Le Brief s'appuie sur les connecteurs claude.ai : Slack, Gmail, Google
Calendar, et selon le métier Granola, Atlassian, Notion, Drive. Ceux qui manquent s'autorisent dans claude.ai →
Réglages → Connecteurs (c'est elle qui clique, tu ne peux pas le faire à sa place). Ne branche que ce qui sert à son
métier, et vérifie chacun par une lecture simple.

## 6. Installer le service

`cd runner && ./install.sh` : service lancé au démarrage de session. Si le script dit qu'un service du même nom existe,
relance avec `BRIEF_LABEL=local.brief-dashboard ./install.sh`. Ouvre la page, vérifie qu'elle répond, prends une capture
et montre-la-lui : le menu et l'accueil correspondent-ils à ce qu'elle a décrit ? Corrige jusqu'à ce que oui.

## 7. Téléphone (seulement si elle a dit oui)

Tailscale sur le Mac et sur le téléphone, même compte (`brew install --cask tailscale`, elle se connecte elle-même).
Relance `./install.sh` : il affiche l'adresse HTTPS à ouvrir sur le téléphone, puis « Ajouter à l'écran d'accueil ».
Dans la page : « Activer les notifications ».

## 8. Sauvegarde

`node runner/backup.js setup --github` crée son dépôt privé `brief-data` et y pousse. Vérifie avec
`node runner/backup.js status`. Dis-lui : tes tâches, ta mémoire et tes adaptations partent là chaque nuit, et c'est ce
qui permet de tout remonter sur un autre Mac.

## 9. Lui montrer, en deux minutes

Ajouter une tâche, lancer un agent dessus, lire la réponse, valider un brouillon. Où changer quelque chose : « demande
à Claude Code dans ce dossier ». Le bandeau « Mettre à jour » apparaît quand le Brief évolue : un clic,
ses adaptations sont gardées.

Avant de conclure : `node runner/update.js smoke` doit répondre `ok: true`, et `curl -s localhost:<port>/api/me` doit
montrer ses réflexes sans erreur.

Termine par un récap court : ce qui est installé, ce qui reste à autoriser de son côté, et ce que tu as adapté pour elle.

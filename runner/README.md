# Brief

Vue d’ensemble avec diagramme (système 1 et système 2, données, coûts) : `../ARCHITECTURE.md`.

Tableau des tâches du matin, avec un agent Claude par tâche, lancé sur ce Mac.

- `server.js` : serveur Node sans dépendance, port 8790, accessible seulement depuis ce Mac et le réseau Tailscale.
- `public/index.html` : la page.
- `pwa.js`, `public/sw.js`, `public/icons/` : app installable sur l'écran d'accueil (manifeste, service worker qui garde la page en cache, icônes).
- `data/tasks.json` : la liste des tâches (remplace la Sheet « Mes actions »). Statuts todo, doing, waiting, done ; notes = historique et preuves.
- `data/meetings.json`, `data/features.json` : récaps de meetings et features suivies (anciens onglets de la Sheet).
- `store.js` + `tools/tasks.js` : lecture et écriture de ces fichiers, utilisés par le serveur et par les routines Claude (`node tools/tasks.js` sans argument pour l'aide). Aucune suppression possible.
- `data/brief.json` : écrit chaque matin par la routine « brief du matin » (journée, focus du jour, statut des métriques, sections).
- La to-do du dashboard maison (`../data/todos.json`) est lue en direct ; « Réglée » la coche aussi via `/api/todos`.
- `data/state.json` : historique des lancements d'agents, prompts modifiés des to-do maison. `data/runs/` : journal de chaque agent.

## Agents

Bouton → `claude -p "<prompt>" --output-format stream-json` (Claude Code, ton compte et tes connecteurs claude.ai).
Droits (depuis le 19 nov. 2026) : l'agent est aussi libre que Claude sur le bureau, sans confirmation : terminal,
fichiers du Mac, Chrome (`--chrome`, quatre profils), agenda, Jira, Notion, Drive, tâches planifiées et routines.
Seule exception : envoyer un message à quelqu'un. Un message Slack revient comme proposition et le bouton « Envoyer »
lance un second agent qui n'a le droit qu'à `slack_send_message` ; un mail reste un brouillon Gmail.
Un seul agent à la fois par tâche : un second lancement est refusé tant que le premier travaille.

Répondre à un agent : sous un lancement terminé, la zone « Répondre à l'agent » reprend la même conversation
(`claude --resume <session>`, route `POST /api/runs/<id>/followup`), avec les mêmes règles et les mêmes outils bloqués.
Le fil des échanges précédents s'affiche au-dessus de la réponse.

Vue « Agents » (refaite le 25 nov. 2026, inspirée de T3 Code) : la liste des conversations à gauche, rangée en
« Attendent ta réponse », « En cours », « Terminés » ; la conversation choisie à droite (sur téléphone : la liste, puis la
conversation en plein écran). Voir « Code des agents » plus bas pour les onglets Diff et la PR.

Tri rapide (`digest.js`) : à la fin de chaque agent, un petit modèle sans aucun outil (`claude --model haiku`,
variable `BRIEF_FAST_MODEL`) lit la réponse et rend le résumé, dit si l'agent attend une réponse, et propose urgence
et statut pour la tâche. L'urgence et le statut sont appliqués à la tâche avec une note « Tri automatique » ; « fait »
n'est jamais appliqué seul, c'est un bouton proposé sur la carte. Les to-do du dashboard maison ne sont pas modifiées.

Choix du modèle (`pickModel` dans `digest.js`) : avant chaque lancement, le même petit modèle lit la demande et choisit
Haiku (action simple), Sonnet (travail courant), Opus (exigeant mais cadré) ou Fable (le plus difficile). La liste est dans `digest.js` (`MODEL_LABELS`) ; ce sont des alias, toujours la dernière version de chaque famille ; l'étape « Modèle choisi » s'affiche dans le suivi.
Le menu « Modèle » de la zone de prompt permet d'imposer un modèle. Une suite garde le modèle de sa conversation ;
l'envoi d'un message Slack validé part toujours avec Haiku. Si le choix échoue, c'est Fable.

Les réponses des agents sont affichées en markdown mis en forme (rendu maison dans `public/index.html`, fonction `md`).

Outils bloqués : seulement l'envoi Slack et l'envoi de mails (`DISALLOWED` dans `server.js`).

## Preuves visuelles et annotation au stylet

- Chaque agent reçoit le dossier de sa tâche (`data/files/<tâche>/`) et doit y déposer une capture « preuve-<HHMM>-<sujet>.png », ou un enregistrement `.mp4` pour une animation, avant de rendre la main dès que son travail change quelque chose de visible (règle dans `AGENT_RULES`, `server.js`).
- Dans le panneau d'une tâche, « Annoter » sur une image ou une vidéo ouvre l'éditeur plein écran (`annotate` dans `public/more.js`). Pour une vidéo : pause sur le bon moment, puis « Annoter cette image ».
- Stylet (Apple Pencil) : la pression règle l'épaisseur. Dès qu'un stylet a servi, le doigt et la paume ne dessinent plus. Souris et doigt dessinent tant qu'aucun stylet n'a servi.
- « Enregistrer » range une image « annot-<capture>-<HHhMM>.png » avec la tâche (et le commentaire dans l'historique). « Enregistrer et renvoyer à l'agent » la transmet aussi à l'agent dans la même conversation, avec le commentaire ; l'agent doit traiter chaque marque puis refaire une capture du même écran.
- Les fichiers sont servis avec la lecture par morceaux (`Range`), indispensable pour lire une vidéo dans Safari sur iPhone et iPad.

## Chantiers (vue « Chantiers », data/projects.json)

Vocabulaire :
- Dépôt : le code d'une app ou d'un outil (un repo git, permanent).
- Chantier : un objectif de code dans un ou plusieurs dépôts, sur sa branche et dans sa copie de travail (worktree), qui finit par une PR ou un merge.
- Tâche : une action ponctuelle, souvent rattachée à un chantier.

Dans le code, les chantiers gardent le nom technique « projects » (`projects.js`, `tools/project.js`, champ `project` des tâches).

- Dépôts : recensés sur le Mac (3 niveaux sous `~/Documents`, 1 sous `~`), sans les copies de travail ni les sous-modules.
  Commande `node tools/project.js repos`, route `GET /api/repos`.
- Création, au choix :
  - Un ou plusieurs dépôts existants : une branche `feature/<chantier>` et une copie de travail par dépôt dans `~/Documents/chantiers/<chantier>/<dépôt>`.
    Le Brief copie `local.properties` et `.env*`, relie `keystores` et `node_modules`, et récupère les sous-modules.
  - Un seul dépôt en travail direct, sans copie : pour un outil qui tourne en direct, comme le dashboard.
  - Un nouveau dépôt : `~/Documents/<nom>`, `git init`, README et premier commit, sans GitHub.
- Premier push : `node tools/project.js push <chantier>` (ou bouton « Pousser », avec une confirmation) pousse les branches.
  Un dépôt sans GitHub reçoit d'abord un dépôt GitHub privé (`gh repo create --private`), jamais public.
- Rattachement d'une tâche, dans l'ordre :
  1. Mots-clés du chantier, automatiquement à chaque ajout, y compris par les routines.
  2. Tri rapide de la saisie à la volée, en second recours.
  3. L'agent lui-même, qui reçoit la liste des chantiers actifs (`tools/project.js link`).
  4. À la main, champ « Chantier » du panneau.
- Un agent sur une tâche rattachée reçoit `projects.brief()` : ses dossiers, la règle du travail direct, le push privé.
- Rien n'est supprimé : un chantier fini passe en « Terminé » ; ses copies restent jusqu'à ce que tu les retires (`git worktree remove`).

## Code des agents : diff, PR, surveillance (`code.js`, sans modèle)

Idées reprises de T3 Code (t3.codes) pour les tâches rattachées à un chantier.
- Photos : avant et après chaque lancement d'agent, `code.js` photographie les copies de travail du chantier (un arbre
  git écrit dans un index temporaire : ni fichiers, ni index, ni branche ne bougent ; environ 0,5 s). Gardées dans `git`
  de la fiche du lancement. git peut effacer ces photos après deux semaines : le diff d'un vieux lancement disparaît alors.
- Onglet « Diff » de la conversation : ce que le dernier échange a changé, ou toute la conversation
  (`GET /api/runs/<id>/diff?scope=turn|conv`). Pendant qu'un agent travaille, « Actualiser » compare avec l'état actuel.
- « Commit + PR brouillon » : reprend la conversation avec une consigne fixe (`prRequest` dans `server.js`) : commiter ce
  qui relève de la tâche, pousser, ouvrir une PR en brouillon, ne rien fusionner. Ton clic vaut accord.
  Les liens de PR trouvés dans une réponse d'agent sont gardés dans `prs` et affichés sur la conversation.
- Surveillance : une PR créée par ce bouton est suivie d'office ; les autres avec « Surveiller ». Toutes les 5 minutes,
  un appel `gh` compare avec l'état précédent (`data/watch.json`). CI en échec, relecture, commentaire, fusion ou
  fermeture : la conversation passe dans « Attendent ta réponse » avec « Demander à l'agent de corriger », et une
  notification part. Aucun modèle n'est lancé sans ton clic. Une PR fusionnée ou fermée n'est plus suivie.

## Mémoire et apprentissages (memoire.js, sous-onglet Agents → Apprentissages)

Le Brief apprend tes attentes à partir de tes corrections, et rien ne change sans ton accord.
- Signaux (sans modèle, `data/signals.jsonl`) :
  - message Slack proposé envoyé tel quel ou retouché (`slack_sent` / `slack_edited`) ;
  - réponse de « À répondre » envoyée telle quelle ou retouchée (`reply_sent` / `reply_edited`) ;
  - prompt de tâche réécrit (`prompt_edit`) et suite donnée à un agent (`followup`) ;
  - tâche tapée à la main (`manual_task`) ;
  - chantier, urgence, périmètre ou échéance corrigés (`project_fix`, `triage_fix`) ;
  - modèle imposé (`model_forced`) ;
  - tâche auto fermée sans agent (`closed_without_agent`) et proposition refusée (`proposal_refused`).
- Réflexion : chaque jour ouvré à 19 h, seulement s'il y a de nouvelles corrections, ou avec « Réfléchir maintenant ».
  Sonnet, sans outils, ~0,1 $. Elle propose au plus 4 changements, notifiés sur le téléphone. Tu acceptes ou refuses (avec une raison, qu'elle relit).
- Fichiers :
  - `memoire/profil.md` et `ton.md` (racine du Brief) : lus par chaque agent ;
  - `memoire/tri.md` : lu par « À répondre » et le tri de la saisie rapide ;
  - `memoire/playbooks/<fiche>.md` : une fiche par type de tâche. Une seule est donnée à un agent, choisie par le même appel Haiku que le modèle ; une suite garde sa fiche.
- Plafonds durs, vérifiés à l'acceptation :
  - profil 2 500 caractères, ton 3 500, profil + ton 6 000 (~1 500 tokens par agent) ;
  - tri 2 500, une fiche 2 000, 12 fiches au plus.
  Au-delà, la proposition est écartée : la réflexion doit compresser au lieu d'empiler.
- Annulation : `data/memoire/history.jsonl` garde l'avant et l'après de chaque changement accepté (« Annuler la dernière modification »).
- Mesures : messages envoyés sans retouche, corrections par tâche, tâches tapées à la main, coût moyen d'un agent, taille de la mémoire.
- La réflexion ne peut pas donner plus de droits aux agents (envoi, suppression, push) : ces interdits restent dans `AGENT_RULES`.

## Barre « Demande » (intent.js, search.js, tools/embed.swift)

La barre du haut remplace « Nouvelle tâche ». Pendant la frappe, la recherche locale s'affiche. Entrée envoie la demande.
- Aiguillage (`intent.js`), système 1 d'abord.
  - Préfixes : `?` question, `!` agent, `+` tâche.
  - Puis la forme de la phrase : point d'interrogation ou mot interrogatif = question ; verbe d'action (« implémente », « corrige »…) = agent ; « penser à », « acheter »… = tâche.
  - Haiku ne tranche que si les règles hésitent.
  - Transparent : la page n'affiche qu'une ligne de résultat (« Salon allumé », « Rappel vendredi 9 h »). « pas ça ? » propose les autres types ; ce que la mauvaise demande avait créé est défait. « Annuler » quand c'est réversible.
  - Les résultats immédiats s'effacent après 12 s. Une question reste jusqu'à ce que tu la fermes (gardé côté serveur, `state.asksClosed`) ou 30 min après sa réponse.
- **Question** : réponse directe, sans tâche.
  - Le Mac cherche d'abord dans les données du Brief (`search.js`) : tâches et notes, réponses d'agents, meetings, messages, brief du jour, chantiers, features, questions déjà posées.
  - Seuls les extraits qui partagent de vrais mots avec la question sont donnés à un agent Sonnet en lecture seule (`ASK_TOOLS`). Il ne fouille Granola, Slack, Gmail, Jira, l'agenda, Notion ou Drive que si c'est nécessaire.
  - On peut enchaîner (même conversation) ou en faire une tâche. Ordre de grandeur : 15 à 30 s, environ 0,30 $.
- **Agent** : une tâche est créée avec ta phrase comme prompt, et l'agent part tout de suite. La tâche reçoit un titre propre en parallèle et se rattache à un chantier par mots-clés.
- **Tâche** : rangée comme avant (titre, périmètre, urgence, prompt).
- **Maison** (`home.js`, sans modèle) : « allume le salon », « éteins tout », « chauffage à 19 dans la chambre », « mets Netflix sur la télé », « volume du salon à 30 ». Passe par les routes du dashboard maison.
- **Message** (« dis à Camille que… ») : un agent Sonnet rédige le brouillon Slack avec le bouton Envoyer. La tâche se ferme seule une fois le message parti.
- **Rappel** (`reminders.js`, sans modèle) : « rappelle-moi vendredi de… », « demain 14h », « dans 2 heures », « tous les lundis ». Vérifié chaque minute : notification et tâche urgente.
- **Surveillance** (`reminders.js`) : « préviens-moi quand la PR de Camille est mergée » (PR retrouvée via `gh`, suivie par `code.js`, autres PR possibles proposées) ; « quand Inès me répond » (comparé, sans modèle, aux expéditeurs de chaque relevé « À répondre »).
- **À retenir** (« à l'avenir… ») : appliqué tout de suite dans la mémoire, annulable. Au-delà du budget, reste à valider dans Apprentissages.
- **Mise à jour** (« la bordure c'est fait », « passe X en urgent ») : tâche retrouvée par la recherche locale, sans modèle ; si deux tâches se valent, la page demande laquelle.
- **Montrer** (« montre la dernière capture de… ») : fichiers des tâches affichés en vignettes.
- **Chiffres** (« revenus d'hier ? ») : dernier relevé de métriques s'il a moins de 12 h, sinon une vraie question.
- Recherche (`search.js`, sans modèle Claude) : BM25 (mots-clés, accents ignorés, petit radical français) et vecteurs de phrases calculés sur le Mac (`tools/embed`, NaturalLanguage d'Apple, mis en cache dans `data/index/vectors.json`).
  Ces vecteurs départagent mal à eux seuls : ils renforcent les documents trouvés par mots-clés, et ne remontent seuls un document que si les mots-clés n'ont rien trouvé.
  `tools/embed` est compilé par `install.sh` (`swiftc -O embed.swift -o embed`), il n'est pas versionné.

## Supprimer une tâche

« Supprimer la tâche » (bas du panneau) : doublon, inutile ou plus d'actualité. Une tâche du Brief passe au statut `dropped`.
Elle disparaît de toutes les vues mais reste dans `tasks.json`, avec la raison en note. Une to-do maison est effacée du dashboard.
La raison est notée pour la mémoire (`task_dropped`) : elle apprend ce qui n'aurait pas dû devenir une tâche.

## Notifications

`push.js` (serveur) + `public/push.js` (bouton de la vue Agents) + `public/sw.js` (affichage) : notification sur chaque
appareil abonné quand un agent fini demande ton attention : il pose une question (« Attend ta réponse »), un message
Slack est à valider, ou il a échoué. Rien pour un agent simplement terminé ou arrêté à la main.

- Activer : vue Agents → « Activer les notifications », sur chaque appareil (téléphone : depuis l'app installée, en HTTPS).
- Web Push standard, sans dépendance. Le texte est chiffré pour l'appareil ; le relais Google ou Apple ne le lit pas.
- `data/push.json` : clés du serveur et appareils abonnés. Le supprimer désabonne tout le monde.
- Routes : `GET /api/push/key`, `POST /api/push/subscribe`, `/unsubscribe`, `/test`. Déclenchement : `notifyRun` dans `server.js`.
- `BRIEF_PUSH_CONTACT` : contact transmis au relais (adresse neutre par défaut).
- La notification arrive même si Tailscale est éteint sur le téléphone ; ouvrir l'app demande Tailscale. Le Mac doit avoir Internet.
- `notify.js` : simple renvoi vers `push.js`, reste d'une écriture en parallèle ; peut être supprimé.

## Installation

`./install.sh` (une fois) : service launchd `local.brief`, relancé au démarrage.
Journal : `data/server.log`. Arrêt : `launchctl bootout gui/$(id -u)/local.brief`.

## App sur l'écran d'accueil

Adresse : `https://<ta-machine>.<ton-tailnet>.ts.net:8443` (HTTPS réservé au réseau Tailscale, posé par
`tailscale serve --https=8443`, refait par `install.sh`). Tailscale doit être allumé sur le téléphone.

- Android (Chrome) : menu ⋮ → « Ajouter à l'écran d'accueil » → « Installer ».
- iPhone (Safari) : Partager → « Sur l'écran d'accueil ».

L'app s'ouvre sans barre de navigateur et se recharge à chaque retour dessus. Sans réseau, la page s'ouvre depuis
le cache mais les tâches ne se chargent pas. Retirer l'adresse : `tailscale serve --https=8443 off`.

## Suivi en direct et lancements

La page ouvre un seul flux de suivi par lancement (`watchRun` dans `public/index.html`), partagé entre les vues et fermé
quand plus rien ne l'affiche. Ne pas recréer d'`EventSource` ailleurs : le 19 nov. 2026, un flux ouvert à chaque
rafraîchissement et jamais fermé saturait le navigateur, et les clics en attente partaient ensemble (8 lancements d'un coup).
Garde-fous : bouton grisé dès le clic, un seul lancement à la fois par tâche côté page et côté serveur (réponse 409).

## Défilement

Règles posées dans le bloc « défilement » du style de `public/index.html` : la page derrière le panneau ne défile pas ;
pas de défilement latéral de la page ; sur écran tactile, une réponse d'agent ne défile pas dans son cadre (c'est la
page qui défile) ; les étapes d'un agent terminé sont repliées. La page ne se recharge pas toute seule pendant 4 s
après un geste de défilement, et garde la position entre deux affichages.

## Mise à jour de l'app ouverte

Le serveur inscrit la version de la page (`data-v`, date de `public/index.html` et `public/push.js`) et la renvoie dans
`/api/brief`. Une app restée ouverte se recharge seule quand elle diffère, sauf pendant une saisie, et rouvre le panneau
et la position où tu étais. Une app ouverte avant le 19 nov. 2026 (15 h) doit être fermée et rouverte une fois.

## Vues

Menu de 6 entrées depuis la refonte du 25 nov. 2026 (avant : 10 vues, avec des doublons) :
- Aujourd'hui : statistiques (À traiter, Agents, PR, Métriques), « À répondre », « Ce qui t'attend », Brief du jour, agenda.
- Tâches (tableau), Agents, Métriques (id `android`, seul endroit des « Features suivies »).
- Code : sous-onglets Chantiers et Pull requests. Journal : sous-onglets Semaine et Meetings.
- `GROUPS` dans `public/index.html` fixe ces regroupements ; les anciennes adresses (`#inbox`, `#digest`, `#prs`, `#week`…)
  mènent toujours au bon endroit.
- Retirés : la vue « Brief du jour » (la carte de l'accueil montre tout), la vue « À répondre » (carte de l'accueil),
  l'horloge des agents et « Terminé récemment » sur l'accueil, le tableau des lancements de la semaine (remplacé par
  un tableau par tâche, le détail est dans Agents).

- Brief du jour : les `sections` de `data/brief.json`. Sur l'accueil, carte dépliée tant qu'il n'est pas lu (un clic
  sur un résumé l'affiche en entier, avec ses liens), puis une ligne ; « lu » est gardé dans le navigateur
  (`briefDigestRead`, date et heure du brief).
- Métriques : `android` de `data/brief.json` (verdict, summary, metrics, chart, et en option `details` =
  `[{title, text, links}]`). Le serveur garde une ligne par jour et les revenus quotidiens dans
  `data/android-history.json` (le brief ne donne que 8 jours) ; la page les affiche sur 8, 30 ou 90 jours.

## Assistant : collecteurs, boîte de réponse, agenda, capture, semaine

- `jobs.js` : deux collecteurs en lecture seule (sans terminal, fichiers, Chrome ni envoi), lancés par le serveur en
  semaine et à la demande (`POST /api/jobs/<nom>/run`). `android` (9 h, 13 h, 17 h) écrit `data/android-live.json` ;
  `inbox` (9 h, 11 h, 14 h, 16 h, 18 h) écrit `data/inbox.json`. Horaires dans `JOBS`. Ils tournent sur l'abonnement Claude, comme les agents.
  `BRIEF_NO_JOBS=1` coupe les passages automatiques.
- Vue « À répondre » : chaque message a une réponse proposée, modifiable. Slack part par un agent qui n'a droit qu'à
  l'envoi ; un mail devient un brouillon Gmail. Rien ne part sans clic.
- Agenda : « Accepter » / « Décliner » sur une invitation sans réponse (agenda principal, `calendarLabel` : agent limité à l'agenda ; autres
  agendas : agent normal par Chrome) ; « Préparer » crée une tâche et lance l'agent de préparation.
- Journal des actions : `actionsOf` dans `server.js` tire du journal d'un lancement ce que l'agent a fait (commandes,
  fichiers, agenda, tickets, brouillons, routines, Chrome), gardé dans `actions` du lancement.
- Capture rapide : `POST /api/tasks/quick` crée la tâche avec le texte tapé, puis `classifyTask` (`digest.js`) la range.
- `public/more.js` : code de ces vues, chargé avant le script de `index.html`. Recherche globale (⌘K), vue « Semaine ».

## Usage de l'abonnement

Pas de prix affiché : les agents tournent sur l'abonnement Claude. Chaque lancement garde ses `tokens` (envoyés, reçus,
cache écrit, cache relu) ; la page affiche envoyés + reçus + cache écrit. Claude Code annonce pendant chaque lancement où
en est le quota (fenêtre de 5 h et semaine) : le dernier état est gardé dans `data/plan.json` et affiché en bas du menu
et dans la vue « Semaine ». Sans agent en cours, le serveur le redemande au plus toutes les 10 minutes tant que la page est ouverte
(`probePlan` : un appel Haiku sans outil, environ 2 500 tokens) ; un clic sur le bloc le redemande tout de suite.

## Fichiers joints

Photos, vidéos, PDF… se joignent à une tâche depuis son panneau (bouton, glisser-déposer, coller) ou par le trombone
d'une zone de réponse. Ils sont gardés dans `data/files/<tâche>/` (2 Go par fichier au plus). À chaque lancement, l'agent
reçoit leurs chemins ; à une réponse, seulement ceux ajoutés depuis le dernier échange. Les noms transmis sont gardés
dans `attached` du lancement. Routes : `POST /api/tasks/<id>/files` (corps = le fichier, nom dans `X-Filename`),
`GET` et `DELETE /api/tasks/<id>/files/<nom>`.

## Pull requests (vue « PR »)

`github.js` lit GitHub avec le `gh` du Mac (compte déjà connecté), sans modèle : un seul appel GraphQL, gardé 3 minutes, relancé quand la page est ouverte (bouton « Actualiser » pour forcer).
- **À relire** : PR ouvertes où ta relecture est demandée, plus celles que tu as déjà relues et où l'auteur a poussé des commits depuis. « Préparer la relecture » crée une tâche et lance un agent qui lit la PR et te prépare tes remarques, sans rien publier sur GitHub.
- **Mes PR** : état de la CI, relecteurs attendus, approbations, changements demandés, discussions ouvertes, « Prête à fusionner ».
Seules les PR modifiées ces 21 derniers jours apparaissent (`RECENT_DAYS`). Le badge du menu compte les PR à relire.

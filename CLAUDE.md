# Brief — à lire par tout agent qui ouvre ce dépôt

Un tableau de bord personnel où un agent Claude prend chaque tâche. Chacun l'installe sur sa
machine et l'adapte à son métier (dev, support, design, finance…). Présentation : `README.md`.

**On te donne juste le lien de ce dépôt et on te dit « installe-moi le Brief » ?** Clone-le dans `~/Documents/brief-dashboard`,
puis suis `.claude/skills/brief-onboarding/SKILL.md` du début à la fin. Rien d'autre à deviner.

## Trois couches : qui a le droit de changer quoi

| Couche | Où | Qui la change | Mise à jour |
|---|---|---|---|
| 1. Cœur | ce dépôt (`runner/`) | le mainteneur, par le dépôt principal | bouton « Mettre à jour » |
| 2. Personnel | `~/.brief` (`BRIEF_HOME`) | la personne et ses agents, librement | jamais touché |
| 3. Retouches du cœur | commits locaux dans ce dépôt | la personne, quand la couche 2 ne suffit pas | fusionnées à chaque mise à jour |

**Couche 2 d'abord.** Avant de toucher à `runner/`, cherche si le besoin tient dans `~/.brief` :
- `config.json` : identité, périmètres des tâches, collecteurs (`jobs`) et leurs prompts, règles en plus pour les agents
  (`agentRules`), menu (`ui.menu` = entrées affichées et leur ordre, `ui.home` = vue d'arrivée). Tous les réglages et
  leurs valeurs par défaut : `runner/config.js`.
- `reflexes/*.js` : ses surveillances sans modèle (`{ every, run(ctx) → { data, alert, task } }`), voir `runner/reflexes.js`.
- `views/*.js` : tout ce qu'elle voit. Un fichier peut déclarer un écran `Brief.view({ id, label, render(el, ctx) })`,
  une tuile de chiffre de l'accueil `Brief.stat({ id, label, go, value(ctx) → { n, sub } })` et une carte de l'accueil
  `Brief.card({ id, label, side, render(el, ctx) })`. `ctx` : `data` (données du Brief), `me(réflexe)`, `act(action, input)`,
  `go(vue)`, `h` (fabrique d'éléments), `api`.
- `actions/*.js` : le côté serveur de ses boutons (`{ label, run(ctx, input) }`), voir `runner/actions.js`.
- **L'accueil se compose dans `config.json`** : `ui.stats` (tuiles, dans l'ordre : `board`, `agents`, `prs`, `android` du
  cœur, ou ses `Brief.stat`) et `ui.today` (blocs, dans l'ordre : `inbox`, `focus`, `digest`, `agenda` du cœur, ou ses
  `Brief.card`). L'accueil d'un dev et celui du support n'ont pas à se ressembler.

Une fonctionnalité complète (surveillance + écran + tuile + carte + bouton) tient donc entièrement dans `~/.brief` :
exemple de bout en bout dans `examples/` (`reflexes/disque.js`, `views/disque.js`, `actions/disque-tache.js`). **Rien de ce
qui est dans `~/.brief` n'est touché par une mise à jour** ; l'essai d'avant relance vérifie même que ces fichiers se
chargent encore avec la nouvelle version.
- `memoire/` : `profil.md`, `ton.md`, `tri.md`, `playbooks/`.

**Couche 3 si besoin.** La personne a le droit de modifier le cœur chez elle (un écran du cœur à refaire, un
comportement à changer). Dans ce cas :
- fais un commit local clair, **jamais de push** sur le dépôt principal ;
- ajoute une ligne datée dans `~/.brief/core/ADAPTATIONS.md` : ce qui change et pourquoi. L'agent de mise à jour s'en
  sert pour garder l'intention quand le dépôt principal modifie les mêmes fichiers ;
- lance `node runner/update.js smoke` avant de relancer le service ;
- si l'idée peut servir à d'autres, propose plutôt une PR au dépôt principal (ou un point d'extension en couche 2).

**Ce qu'on ne retouche pas en local** (cœur protégé, seul le mainteneur le change, par PR relue) : les règles de
sécurité des agents et les outils bloqués (`server.js` : `DISALLOWED`, validation avant tout envoi de message),
`backup.js`, `update.js`, `config.js`, `store.js`. En cas de conflit sur ces fichiers, la version du dépôt principal gagne.

## Sauvegarde et mise à jour (sans modèle d'abord)

- `runner/backup.js` : chaque nuit, commit de `~/.brief` dans le dépôt de données privé de la personne, avec dans
  `~/.brief/core/` le patch de ses retouches du cœur (`local.patch`) et le commit de base (`upstream.json`).
- `runner/update.js` : compare avec le dépôt principal ; la page affiche un bandeau « Mettre à jour » quand il y a du
  nouveau. Au clic : sauvegarde → fusion → essai du serveur sur une copie des données → relance. Conflit ou essai
  raté : retour à l'état d'avant, et un agent qui connaît la personne reprend la fusion (tâche créée dans son Brief).
- Autre machine : cloner ce dépôt, `git clone <dépôt de données> ~/.brief`, `node runner/update.js restore`, `runner/install.sh`.

## Règles pour un agent qui travaille ici

- Rien de personnel dans ce dépôt (nom, adresse, jeton, données) : tout va dans `~/.brief`. Les secrets vont au
  trousseau macOS, jamais dans un fichier.
- Français, phrases courtes. Un changement visible se prouve par une capture.
- Essayer sans rien déclencher : `BRIEF_HOME=/tmp/essai BRIEF_NO_JOBS=1 BRIEF_NO_REFLEXES=1 BRIEF_NO_BACKUP=1
  BRIEF_NO_UPDATE=1 CLAUDE_BIN=/usr/bin/false BRIEF_HOST=127.0.0.1 BRIEF_PORT=8799 node runner/server.js`.
- Détail du fonctionnement interne : `runner/README.md` (écrit pour le Brief d'origine, en cours de réécriture).

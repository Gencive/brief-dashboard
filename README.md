# Brief

Un tableau de bord personnel, pour les tâches pro comme perso, où un agent Claude prend chaque tâche. Chacun l'installe
sur sa machine et l'adapte à son métier. Principe « système 1 d'abord » : des scripts sans modèle surveillent et comparent avec l'état précédent ; un
modèle n'est réveillé que si quelque chose a changé, ou quand la personne clique.

## Installer

Donne le lien de ce dépôt à Claude Code et écris « installe-moi le Brief ». Il suit `CLAUDE.md` puis le skill
`.claude/skills/brief-onboarding` : prérequis, court entretien sur ton métier, config, premières vues, connecteurs,
téléphone (Tailscale) si tu le veux, sauvegarde.

Pour l'essayer d'abord sans rien installer sur ta machine : `docker compose up -d --build`, puis
http://localhost:8791 (voir `docs/docker.md`).

## Adapter sans perdre les mises à jour

Chacun a ses besoins : le support n'a pas les besoins d'un dev. Trois couches (détail dans `CLAUDE.md`) :

1. **Le cœur** (`runner/`) : commun, changé par le dépôt principal.
2. **Le personnel** (`~/.brief`) : config, menu, composition de l'accueil (`ui.stats`, `ui.today`), réflexes, vues, tuiles,
   cartes, actions, mémoire. Une fonctionnalité complète y tient. Libre, jamais touché par une mise à jour.
3. **Les retouches du cœur** : permises chez soi, en commits locaux. Elles sont recopiées chaque nuit en patch dans
   `~/.brief/core/`, donc dans le dépôt de sauvegarde.

Quand le dépôt principal avance, la page affiche « Mettre à jour » (`runner/update.js`, comparaison sans modèle). Au
clic : sauvegarde, fusion avec les retouches locales, essai du serveur sur une copie des données, relance. Si la fusion
bute ou si l'essai échoue, tout revient à l'état d'avant et un agent qui connaît la personne reprend la mise à jour.

## Ce que contient ce dépôt

**`runner/`** tourne sur la machine de chaque personne. C'est là que vit la personnalisation : son dashboard, ses vues,
ses réflexes, ses actions, sa mémoire. Les agents Claude Code y ont son terminal, ses fichiers, ses connecteurs.
Relier les Brief de plusieurs personnes entre eux est un projet à part, pour plus tard.

## Ce qui est à la personne : `BRIEF_HOME` (`~/.brief` par défaut)

Le code du runner est commun et ne contient rien de personnel. Au premier lancement, `~/.brief/` est créé à partir de
`runner/template/` :

| Chemin | Rôle |
|---|---|
| `config.json` | qui elle est, ses périmètres de tâches, ses collecteurs et leurs heures, ses profils Chrome, ses dépôts |
| `memoire/` | `profil.md`, `ton.md`, `tri.md`, `playbooks/` : ce que le Brief apprend de ses corrections, avec son accord |
| `reflexes/*.js` | ses réflexes système 1 (voir `runner/reflexes.js`) : `{ every, run(ctx) → { data, alert, task } }` |
| `views/*.js` | ses vues : `Brief.view({ id, label, render(el, ctx) })`, qui lisent les données de ses réflexes |
| `data/` | tâches, lancements d'agents, signaux… jamais dans le dépôt du code |

Un réflexe ne notifie et ne crée de tâche que quand la clé de son alerte change : même alerte = silence. Aucun modèle
n'est lancé par un réflexe ; c'est la personne qui lance l'agent depuis la tâche.

Exemple complet (réflexe + vue « Disque ») dans `examples/`.

## Sauvegarde de nuit : un dépôt de données par personne

`BRIEF_HOME` est un dépôt git à lui seul, séparé de celui du code. Chaque nuit (3 h par défaut, rattrapé au réveil du
Mac), `runner/backup.js` y fait un commit s'il y a du nouveau, puis un `git push` si un dépôt distant est réglé. Aucun
modèle ; une notification part seulement quand la sauvegarde se met à échouer.

```sh
node runner/backup.js setup --github     # crée un dépôt GitHub privé « brief-data » et y pousse (ou : setup <url git>)
node runner/backup.js                    # sauvegarde tout de suite
node runner/backup.js status
git clone <url> ~/.brief                 # autre machine : ses données…
node runner/update.js restore            # … puis ses retouches du cœur, reposées sur un clone neuf du dépôt principal
```

Sauvegardé : `config.json`, `memoire/`, `reflexes/`, `views/`, et dans `data/` les tâches, meetings, chantiers et leurs
journaux, rappels, signaux. Laissé de côté (`~/.brief/.gitignore`, modifiable) : fichiers joints, transcriptions des
lancements, dossiers de travail, index de recherche, clés de notification, journaux.

## Lancer

```sh
cd runner
BRIEF_HOME=~/.brief node server.js          # http://localhost:8790 (port réglable dans config.json)
```

Variables utiles pour essayer sans rien déclencher : `BRIEF_NO_JOBS=1` (pas de collecteurs), `BRIEF_NO_REFLEXES=1`,
`CLAUDE_BIN=/usr/bin/false` (aucun modèle lancé), `BRIEF_HOST=127.0.0.1`.
`runner/install.sh` installe le service launchd (macOS) ; Tailscale est facultatif.

## Feuille de route

- `runner/README.md` décrit encore le Brief d'origine : à réécrire pour un nouvel arrivant ;
- essayer le skill d'installation avec une personne non développeuse ;
- point d'extension qui manque en couche 2 : les prompts des agents ;
- routines cloud (brief du matin, mise à jour légère) : leurs prompts vivent sur claude.ai, à fournir en gabarits.

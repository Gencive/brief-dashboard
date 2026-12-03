#!/usr/bin/env node
// Chantiers du Brief. Vocabulaire : DÉPÔT = le code (repo git) ; CHANTIER = un objectif de code dans un ou plusieurs dépôts,
// sur sa branche et dans sa copie de travail (worktree) ; TÂCHE = une action ponctuelle, parfois rattachée à un chantier.
// Sortie : JSON.
//   node tools/project.js repos                       dépôts git du Mac (nom, chemin, GitHub, branche par défaut)
//   node tools/project.js list                        chantiers, avec l'état git de leurs copies
//   node tools/project.js active                      chantiers actifs (id, nom, description, mots-clés, chemins)
//   node tools/project.js create '{"name":…,"description":…,"keywords":["…"],"repos":["/chemin/du/dépôt",…],"newRepo":"nom","direct":false,"base":"…","branch":"feature/…"}'
//        repos : dépôts existants (une copie de travail chacun) ; newRepo : crée ~/Documents/<nom> (git init, sans GitHub) ;
//        direct : un seul dépôt existant, travail dans le dépôt lui-même sans copie (ex. un dashboard qui tourne en direct).
//   node tools/project.js update <id> '{"status":"active|paused|done","description":…,"keywords":[…]}'
//   node tools/project.js match "<texte d'une tâche>" chantier probable (mots-clés, sans modèle) ou null
//   node tools/project.js brief <id>                  consignes pour un agent qui travaille dans ce chantier
//   node tools/project.js push <id>                   pousse ses branches ; un dépôt sans GitHub reçoit d'abord un dépôt GitHub PRIVÉ
//   node tools/project.js link <tâche> <id|none>      rattache une tâche du Brief à un chantier (ou l'en détache)
// Aucune suppression : un chantier fini passe en « done », ses copies restent jusqu’à ce que la personne les retire.
'use strict';
const P = require('../projects');
const [cmd, a, b] = process.argv.slice(2);
const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
const parse = (x) => { try { return JSON.parse(x || '{}'); } catch (e) { throw new Error('JSON invalide : ' + e.message); } };
try {
  if (cmd === 'repos') out(P.repos(true));
  else if (cmd === 'list') out(P.view());
  else if (cmd === 'active') out(P.active().map((p) => ({ id: p.id, name: p.name, description: p.description, keywords: p.keywords, repos: p.repos, branch: p.branch })));
  else if (cmd === 'create') out(P.create(parse(a)));
  else if (cmd === 'update') out(P.update(a, parse(b)));
  else if (cmd === 'match') out(P.match(process.argv.slice(3).join(' ')));
  else if (cmd === 'brief') { const p = P.get(a); if (!p) throw new Error('chantier inconnu'); process.stdout.write(P.brief(p) + '\n'); }
  else if (cmd === 'push') out(P.push(a));
  else if (cmd === 'link') out(require('../store').update(a, { project: b === 'none' ? null : b }));
  else { console.error('Commandes : repos | list | active | create JSON | update ID JSON | match TEXTE | brief ID | push ID | link TÂCHE ID|none'); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }

#!/usr/bin/env node
// Outil en ligne de commande pour les routines Claude (via device_bash). Sortie : JSON.
//   node tools/tasks.js list [--open]                 toutes les tâches (ou seulement les non faites)
//   node tools/tasks.js add '{"title":…,"scope":"travail","context":…,"source":{"label","url"},"due":"AAAA-MM-JJ","urgency":1,"prompt":…,"label":…,"origin":"slack","note":…}'
//   node tools/tasks.js update <id> '{"status":"done","note":"preuve : message Slack du 19/11 …"}'
//   node tools/tasks.js meetings                     liste des meetings
//   node tools/tasks.js meeting '{"date":"AAAA-MM-JJ","title":…,"recap":…,"decisions":…,"actions":…,"url":"https://notes.granola.ai/d/…"}'
//   node tools/tasks.js features | feature '{"feature":…,…}'
//   champ "project" (add, update) : id d'un projet actif (node tools/project.js active) ; sans champ, add rattache seul par mots-clés ; null détache.
// Statuts : todo, doing, waiting, done. Périmètres : ceux de config.json (`scopes`), par défaut travail et perso. Aucune suppression possible.
'use strict';
const s = require('../store');
const [cmd, a, b] = process.argv.slice(2);
const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
const parse = (x) => { try { return JSON.parse(x || '{}'); } catch (e) { throw new Error('JSON invalide : ' + e.message); } };
try {
  if (cmd === 'list') out(s.tasks().filter((t) => a !== '--open' || t.status !== 'done'));
  else if (cmd === 'add') out(s.add(parse(a)));
  else if (cmd === 'update') out(s.update(a, parse(b)));
  else if (cmd === 'meetings') out(s.meetings());
  else if (cmd === 'meeting') out(s.addMeeting(parse(a)) || { skipped: 'déjà présent' });
  else if (cmd === 'features') out(s.features());
  else if (cmd === 'feature') out(s.setFeature(parse(a)));
  else { console.error('Commandes : list [--open] | add JSON | update ID JSON | meetings | meeting JSON | features | feature JSON'); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }

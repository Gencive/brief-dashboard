#!/usr/bin/env node
// Command-line tool for Claude routines (via device_bash). Output: JSON.
//   node tools/tasks.js list [--open]                 all tasks (or only the ones not done)
//   node tools/tasks.js add '{"title":…,"scope":"work","context":…,"source":{"label","url"},"due":"YYYY-MM-DD","urgency":1,"prompt":…,"label":…,"origin":"slack","note":…}'
//   node tools/tasks.js update <id> '{"status":"done","note":"proof: Slack message of 19/11 …"}'
//   node tools/tasks.js meetings                     list of meetings
//   node tools/tasks.js meeting '{"date":"YYYY-MM-DD","title":…,"recap":…,"decisions":…,"actions":…,"url":"https://notes.granola.ai/d/…"}'
//   node tools/tasks.js features | feature '{"feature":…,…}'
//   field "project" (add, update): id of an active project (node tools/project.js active); without the field, add attaches by keywords on its own; null detaches.
// Statuses: todo, doing, waiting, done. Scopes: the ids in config.json (default: work, personal). No deletion possible.
'use strict';
const s = require('../store');
const [cmd, a, b] = process.argv.slice(2);
const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
const parse = (x) => { try { return JSON.parse(x || '{}'); } catch (e) { throw new Error('Invalid JSON: ' + e.message); } };
try {
  if (cmd === 'list') out(s.tasks().filter((t) => a !== '--open' || t.status !== 'done'));
  else if (cmd === 'add') out(s.add(parse(a)));
  else if (cmd === 'update') out(s.update(a, parse(b)));
  else if (cmd === 'meetings') out(s.meetings());
  else if (cmd === 'meeting') out(s.addMeeting(parse(a)) || { skipped: 'already present' });
  else if (cmd === 'features') out(s.features());
  else if (cmd === 'feature') out(s.setFeature(parse(a)));
  else { console.error('Commands: list [--open] | add JSON | update ID JSON | meetings | meeting JSON | features | feature JSON'); process.exit(2); }
} catch (e) { console.error(e.message); process.exit(1); }

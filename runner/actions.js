// Actions personnelles : le côté serveur d'une fonctionnalité que la personne ajoute à son Brief, rangé dans
// BRIEF_HOME/actions/<nom>.js (donc jamais touché par une mise à jour). Chaque fichier exporte :
//   module.exports = { label: 'Clore le ticket', async run(ctx, input) { … return { … }; } };
// Une vue ou une carte l'appelle avec ctx.act('<nom>', { … }) → POST /api/act/<nom>. Aucun modèle n'est lancé ici.
// ctx donne : ctx.sh(cmd, args), ctx.fetch, ctx.log(texte), ctx.data(réflexe) (dernières données d'un réflexe),
// ctx.addTask({ title, prompt, urgency }) (crée une tâche ; c'est la personne qui lance l'agent), ctx.notify({ title, body }).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./config');

const DIR = path.join(C.HOME, 'actions');
const LOG = path.join(C.DATA, 'actions.log');
const safe = (n) => /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(n);
const log = (name, text) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${name} ${text}\n`); } catch {} };
const sh = (cmd, args = [], opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 60000, maxBuffer: 8e6, ...opts }, (e, so, se) => (e ? ko(new Error((se || e.message).slice(0, 300))) : ok(so))));
function list() { let files = []; try { files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')); } catch {} return files.map((f) => f.slice(0, -3)).filter(safe); }
async function run(name, input, hooks) {
  if (!list().includes(name)) throw new Error('action inconnue : ' + name);
  const file = path.join(DIR, name + '.js'); delete require.cache[require.resolve(file)]; // relue à chaque appel : modifiable sans redémarrer
  const m = require(file); if (!m || typeof m.run !== 'function') throw new Error('pas de fonction run');
  try { const r = await m.run({ sh, fetch, log: (t) => log(name, t), data: (n) => (require('./reflexes').data(n) || {}).data, addTask: hooks.addTask, notify: hooks.notify }, input || {});
    log(name, 'ok'); return r === undefined ? { ok: true } : r; }
  catch (e) { log(name, 'échec : ' + e.message); throw e; }
}
module.exports = { list, run, safe };

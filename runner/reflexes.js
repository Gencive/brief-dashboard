// Réflexes personnels (système 1) : des petits scripts sans modèle que chacun range dans BRIEF_HOME/reflexes/.
// Chaque fichier exporte :
//   module.exports = {
//     every: 15,                         // minutes entre deux passages
//     label: 'CI de nuit',               // nom lisible (facultatif)
//     async run(ctx) { … return { data, alert, task }; },
//   };
// - data  : n'importe quel objet JSON, gardé dans data/reflexes/<nom>.json et lisible par une vue (GET /api/me/<nom>).
// - alert : { key, title, body } — une notification part seulement quand `key` change (comparaison avec le passage
//           précédent). Même clé = rien de nouveau = silence.
// - task  : { title, prompt, urgency } — créée en même temps qu'une nouvelle alerte. Aucun modèle n'est lancé :
//           c'est la personne qui clique pour lancer l'agent.
// ctx donne : ctx.prev (data du passage précédent), ctx.sh(cmd, args) (exécute une commande, renvoie stdout),
// ctx.fetch, ctx.log(texte).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./config');

const DIR = path.join(C.HOME, 'reflexes');
const OUT = path.join(C.DATA, 'reflexes');
const LOG = path.join(C.DATA, 'reflexes.log');
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const log = (name, text) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${name} ${text}\n`); } catch {} };
const safe = (n) => /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(n);

const running = new Set();
let hooks = { notify: async () => {}, addTask: () => {} };

function list() {
  let files = []; try { files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')); } catch {}
  return files.map((f) => f.slice(0, -3)).filter(safe);
}
function load(name) {
  const file = path.join(DIR, name + '.js'); delete require.cache[require.resolve(file)]; // relu à chaque passage : modifiable sans redémarrer
  const m = require(file); if (!m || typeof m.run !== 'function') throw new Error('pas de fonction run');
  return m;
}
const sh = (cmd, args = [], opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 60000, maxBuffer: 8e6, ...opts }, (e, so, se) => (e ? ko(new Error((se || e.message).slice(0, 300))) : ok(so))));

async function runOne(name) {
  if (running.has(name)) return null; running.add(name);
  const stFile = path.join(OUT, name + '.json'), prev = readJSON(stFile, {});
  try {
    const m = load(name);
    const r = (await m.run({ prev: prev.data, sh, fetch, log: (t) => log(name, t) })) || {};
    const next = { label: m.label || name, at: new Date().toISOString(), ok: true, data: r.data === undefined ? prev.data : r.data, alertKey: prev.alertKey || null };
    if (r.alert && r.alert.key && r.alert.key !== prev.alertKey) {
      next.alertKey = r.alert.key; next.alert = { title: r.alert.title || m.label || name, body: r.alert.body || '', at: next.at };
      log(name, `alerte : ${next.alert.title}`);
      await hooks.notify({ title: next.alert.title, body: next.alert.body, tag: 'reflexe-' + name, url: '/#today' }).catch(() => {});
      if (r.task && r.task.title) hooks.addTask({ title: String(r.task.title).slice(0, 160), prompt: r.task.prompt || '', urgency: r.task.urgency || 2, origin: 'reflexe', note: `Créée par le réflexe « ${next.label} »` });
    } else if (!r.alert) next.alertKey = null; // l'alerte est retombée : la prochaine sera nouvelle
    else next.alert = prev.alert;
    writeJSON(stFile, next); return next;
  } catch (e) {
    log(name, `échec : ${e.message}`); writeJSON(stFile, { ...prev, ok: false, error: e.message, at: new Date().toISOString() }); return null;
  } finally { running.delete(name); }
}

const due = {};
function tick() {
  if (process.env.BRIEF_NO_REFLEXES) return;
  for (const name of list()) {
    let every = 15; try { every = Math.max(1, Number(load(name).every) || 15); } catch (e) { continue; }
    if (Date.now() >= (due[name] || 0)) { due[name] = Date.now() + every * 60000; runOne(name); }
  }
}
function start(h) { hooks = { ...hooks, ...h }; setInterval(tick, 60000); setTimeout(tick, 5000); }
const status = () => list().map((name) => { const s = readJSON(path.join(OUT, name + '.json'), {}); return { name, label: s.label || name, at: s.at || null, ok: s.ok !== false, error: s.error || null, alert: s.alertKey ? s.alert : null }; });
const data = (name) => (safe(name) ? readJSON(path.join(OUT, name + '.json'), null) : null);

module.exports = { start, runOne, status, data, list, safe };

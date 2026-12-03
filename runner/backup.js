#!/usr/bin/env node
// Sauvegarde de nuit de BRIEF_HOME (ce qui est à la personne : config, mémoire, réflexes, vues, tâches…) dans un
// dépôt git à elle, séparé du code du runner. Sans modèle : un `git commit` par nuit s'il y a du nouveau, puis un
// `git push` si un dépôt distant est réglé. Une notification part seulement quand la sauvegarde se met à échouer.
//   node backup.js                     sauvegarde tout de suite
//   node backup.js status              dernier passage, dépôt distant
//   node backup.js setup <url git>     règle le dépôt distant (un dépôt PRIVÉ, à créer avant)
//   node backup.js setup --github [nom] crée un dépôt GitHub privé avec `gh` (nom par défaut : brief-data) et le règle
// Réglages dans config.json : "backup": { "enabled": true, "hour": 3 }.
// Retrouver ses données sur une autre machine : `git clone <url> ~/.brief`, puis lancer le runner.
// Ce qui n'est pas sauvegardé (BRIEF_HOME/.gitignore, modifiable) : fichiers joints, transcriptions des lancements,
// dossiers de travail des agents, index de recherche, clés de notification, journaux.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const C = require('./config');

const conf = { enabled: true, hour: 3, ...(C.cfg.backup || {}) };
const STATE = path.join(C.DATA, 'backup.json');
const IGNORE = `# Sauvegarde du Brief : ce qui ne part pas dans le dépôt de données (lourd, recalculable ou secret).
data/files/
data/runs/
data/work/
data/index/
data/push.json
data/backup.json
data/update.json
data/server.pid.json
*.log
*.tmp
*.bak*
*.tgz
.DS_Store
`;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const sh = (cmd, args, opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 120000, maxBuffer: 16e6, ...opts },
  (e, so, se) => (e ? ko(new Error(String(se || e.message).trim().slice(0, 300))) : ok(String(so)))));
// Identité de repli pour le commit, et jamais de question posée au terminal (le service n'en a pas).
const git = (...args) => sh('git', ['-C', C.HOME, ...args], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
const origin = () => git('remote', 'get-url', 'origin').then((s) => s.trim(), () => '');

// BRIEF_HOME devient un dépôt git à lui seul. Refus s'il est rangé à l'intérieur d'un autre dépôt (le code du runner
// par exemple) : les données personnelles n'ont rien à y faire.
async function ensureRepo() {
  if (!fs.existsSync(path.join(C.HOME, '.git'))) {
    const top = await git('rev-parse', '--show-toplevel').then((s) => s.trim(), () => '');
    if (top) throw new Error(`${C.HOME} est à l'intérieur d'un autre dépôt git (${top}) : déplace BRIEF_HOME ailleurs`);
    await git('init', '-q', '-b', 'main');
  }
  const ig = path.join(C.HOME, '.gitignore'); if (!fs.existsSync(ig)) fs.writeFileSync(ig, IGNORE);
}

let busy = null;
function run() { if (!busy) busy = once().finally(() => { busy = null; }); return busy; }
async function once() {
  const prev = readJSON(STATE, {}), at = new Date(), day = at.toLocaleDateString('sv-SE');
  const out = { at: at.toISOString(), day, ok: true, committed: 0, pushed: false, remote: '' };
  try {
    await ensureRepo();
    await require('./update').exportCore().catch(() => {}); // retouches du cœur → BRIEF_HOME/core/ (update.js)
    await git('add', '-A');
    const changed = (await git('status', '--porcelain')).split('\n').filter(Boolean).length;
    if (changed) {
      const id = await git('config', 'user.email').then(() => [], () => ['-c', 'user.name=Brief', '-c', `user.email=${C.email || 'brief@localhost'}`]);
      await git(...id, 'commit', '-q', '-m', `Sauvegarde du ${day} (${changed} fichier${changed > 1 ? 's' : ''})`);
      out.committed = changed;
    }
    out.remote = await origin();
    if (out.remote) { await git('push', '-q', '-u', 'origin', 'HEAD'); out.pushed = true; }
    out.lastCommit = (await git('log', '-1', '--format=%h %cI').catch(() => '')).trim();
  } catch (e) { out.ok = false; out.error = e.message; }
  // Notification seulement quand l'erreur est nouvelle : même erreur que la veille = silence.
  out.alert = !out.ok && out.error !== prev.error;
  writeJSON(STATE, out); return out;
}

// Un passage par nuit, à partir de l'heure réglée (heure du Mac) ; rattrapé au réveil si le Mac dormait.
function start(notify = async () => {}) {
  if (!conf.enabled || process.env.BRIEF_NO_BACKUP) return;
  const tick = async () => { const now = new Date();
    const last = readJSON(STATE, {}); // déjà faite aujourd'hui : rien ; en échec : nouvel essai au passage suivant, sans notification
    if (now.getHours() < conf.hour || (last.ok && last.day === now.toLocaleDateString('sv-SE'))) return;
    const r = await run(); console.log(`${r.at} sauvegarde : ${r.ok ? `${r.committed} fichier(s)${r.pushed ? ', poussée' : ', locale seulement'}` : 'échec, ' + r.error}`);
    if (r.alert) notify({ title: 'Brief · sauvegarde en échec', body: r.error, tag: 'backup', url: '/#today' }).catch(() => {}); };
  setInterval(tick, 10 * 60000); setTimeout(tick, 30000);
}
const status = async () => ({ home: C.HOME, enabled: conf.enabled, hour: conf.hour, remote: fs.existsSync(path.join(C.HOME, '.git')) ? await origin() : '', last: readJSON(STATE, null) });

async function setup(arg, name) {
  await ensureRepo();
  let url = arg;
  if (arg === '--github') { // dépôt privé, jamais public
    const repo = name || 'brief-data';
    url = (await sh('gh', ['repo', 'create', repo, '--private', '--description', 'Données personnelles du Brief (sauvegarde de nuit)'])).trim().split('\n').pop();
    if (!/^https:\/\//.test(url)) throw new Error('gh n\'a pas rendu l\'adresse du dépôt');
  }
  if (!url) throw new Error('adresse du dépôt manquante : node backup.js setup <url git>  |  setup --github [nom]');
  if (await origin()) await git('remote', 'set-url', 'origin', url); else await git('remote', 'add', 'origin', url);
  return run();
}

module.exports = { run, start, status, setup };

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  const p = !cmd || cmd === 'now' ? run() : cmd === 'status' ? status() : cmd === 'setup' ? setup(a, b) : Promise.reject(new Error('Commandes : (rien) | status | setup <url git> | setup --github [nom]'));
  p.then((r) => { console.log(JSON.stringify(r, null, 1)); if (r.ok === false) process.exit(1); }, (e) => { console.error(e.message); process.exit(1); });
}

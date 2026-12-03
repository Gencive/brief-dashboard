#!/usr/bin/env node
// Mise à jour du code du Brief depuis le dépôt principal, sans casser ce que la personne a adapté.
// Trois couches (voir CLAUDE.md à la racine) :
//   1. le cœur (ce dépôt) : commun, mis à jour par le dépôt principal ;
//   2. BRIEF_HOME (~/.brief) : tout ce qui est à la personne, jamais touché par une mise à jour ;
//   3. ses retouches du cœur : permises, gardées en commits locaux, et recopiées chaque nuit sous forme de patch dans
//      BRIEF_HOME/core/ (donc dans son dépôt de sauvegarde) pour pouvoir tout remonter sur une autre machine.
// Sans modèle d'abord : `check` compare avec le dépôt principal ; `apply` sauvegarde, fusionne, puis essaie le serveur
// sur une copie des données. Un agent n'est appelé (par server.js) que si la fusion bute ou si l'essai échoue.
//   node update.js check     y a-t-il du nouveau ?
//   node update.js apply     sauvegarde, fusion, essai ; revient en arrière si ça casse
//   node update.js smoke     essai seul : le serveur démarre-t-il avec les données de la personne ?
//   node update.js export    écrit BRIEF_HOME/core/ (upstream.json, local.patch)
//   node update.js restore   nouvelle machine : repose les retouches du cœur depuis BRIEF_HOME/core/
//   node update.js restart   relance le service (launchd s'il pointe bien sur ce dépôt ; en conteneur, arrêt puis relance par Docker)
// Réglages dans config.json : "update": { "enabled": true, "branch": "main", "checkMinutes": 60 }.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const C = require('./config');

const ROOT = path.join(__dirname, '..');
const conf = { enabled: true, branch: 'main', checkMinutes: 60, ...(C.cfg.update || {}) };
const UP = `origin/${conf.branch}`;
const STATE = path.join(C.DATA, 'update.json');
const CORE = path.join(C.HOME, 'core');
const LABEL = process.env.BRIEF_LABEL || 'local.brief';
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const sh = (cmd, args, opts = {}) => new Promise((ok, ko) => execFile(cmd, args, { timeout: 120000, maxBuffer: 64e6, ...opts, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(opts.env || {}) } },
  (e, so, se) => (e ? ko(new Error(String(se || so || e.message).trim().slice(0, 600))) : ok(String(so)))));
const git = (...a) => sh('git', ['-C', ROOT, ...a]);
const lines = (s) => s.split('\n').filter(Boolean);
const origin = () => git('remote', 'get-url', 'origin').then((s) => s.trim(), () => '');
const ident = () => git('config', 'user.email').then(() => [], () => ['-c', 'user.name=Brief', '-c', `user.email=${C.email || 'brief@localhost'}`]);

// ---------- y a-t-il du nouveau ? (sans modèle) ----------
async function check({ fetch = true } = {}) {
  const prev = readJSON(STATE, {}), out = { at: new Date().toISOString(), ok: true, behind: 0, ahead: 0, dirty: 0, incoming: [], last: prev.last || null };
  try {
    out.remote = await origin();
    if (!out.remote) { out.reason = 'pas de dépôt principal réglé (git remote origin)'; writeJSON(STATE, out); return out; }
    if (fetch) await git('fetch', '-q', 'origin', conf.branch);
    out.head = (await git('rev-parse', '--short', 'HEAD')).trim();
    out.target = (await git('rev-parse', '--short', UP)).trim();
    out.behind = Number(await git('rev-list', '--count', `HEAD..${UP}`));
    out.ahead = Number(await git('rev-list', '--count', `${UP}..HEAD`));
    out.dirty = lines(await git('status', '--porcelain')).length;
    out.incoming = lines(await git('log', '--format=%s', '-n', '8', `HEAD..${UP}`));
  } catch (e) { out.ok = false; out.error = e.message; }
  out.isNew = !!out.behind && out.target !== prev.target; // notification seulement pour une version pas encore annoncée
  writeJSON(STATE, out); return out;
}

// ---------- les retouches du cœur, recopiées dans BRIEF_HOME/core/ ----------
// local.patch = tout ce qui diffère du dépôt principal (commits locaux, fichiers modifiés ou ajoutés), par rapport au
// commit `base` noté dans upstream.json. Rien n'est réécrit si rien n'a changé (pas de commit de sauvegarde pour rien).
async function exportCore() {
  const remote = await origin(); if (!remote) return { ok: true, skipped: 'pas de dépôt principal' };
  const base = (await git('merge-base', 'HEAD', UP).catch(() => '')).trim(); if (!base) return { ok: true, skipped: `${UP} inconnu (lance check)` };
  const idx = path.join(os.tmpdir(), `brief-idx-${process.pid}`); // index à part : celui de la personne n'est pas touché
  let patch = '';
  try { const env = { GIT_INDEX_FILE: idx }; await sh('git', ['-C', ROOT, 'read-tree', 'HEAD'], { env }); await sh('git', ['-C', ROOT, 'add', '-A'], { env });
    patch = await sh('git', ['-C', ROOT, 'diff', '--binary', '--cached', base], { env }); } finally { fs.rmSync(idx, { force: true }); }
  fs.mkdirSync(CORE, { recursive: true });
  const put = (f, text) => { const p = path.join(CORE, f); let old = null; try { old = fs.readFileSync(p, 'utf8'); } catch {} if (old !== text) fs.writeFileSync(p, text); };
  put('upstream.json', JSON.stringify({ remote, branch: conf.branch, base }, null, 1) + '\n');
  if (patch.trim()) put('local.patch', patch); else fs.rmSync(path.join(CORE, 'local.patch'), { force: true });
  const notes = path.join(CORE, 'ADAPTATIONS.md');
  if (!fs.existsSync(notes)) fs.writeFileSync(notes, '# Mes retouches du cœur du Brief\n\nUne ligne par retouche : la date, ce qui a changé, et surtout pourquoi. L\'agent de mise à jour s\'en sert pour\ngarder l\'intention quand le dépôt principal change les mêmes fichiers.\n');
  return { ok: true, base: base.slice(0, 8), patch: patch.trim() ? lines(patch).length : 0 };
}
// Nouvelle machine : le dépôt principal vient d'être cloné, BRIEF_HOME vient du dépôt de sauvegarde.
async function restoreCore() {
  const up = readJSON(path.join(CORE, 'upstream.json'), null), file = path.join(CORE, 'local.patch');
  if (!up || !fs.existsSync(file)) return { ok: true, restored: false, why: 'aucune retouche du cœur à reposer' };
  if (lines(await git('status', '--porcelain')).length || Number(await git('rev-list', '--count', `${UP}..HEAD`).catch(() => '0'))) throw new Error('ce dépôt a déjà des modifications locales : restore ne s\'applique qu\'à un clone neuf');
  await git('cat-file', '-e', up.base + '^{commit}').catch(() => { throw new Error(`commit de base ${up.base.slice(0, 8)} introuvable dans ce clone`); });
  const before = (await git('rev-parse', 'HEAD')).trim();
  await git('reset', '-q', '--hard', up.base);
  try { await git('apply', '--index', '--binary', file); await git(...(await ident()), 'commit', '-q', '-m', 'Adaptations locales (reposées depuis la sauvegarde)'); }
  catch (e) { await git('reset', '-q', '--hard', before); throw new Error('patch non applicable : ' + e.message); }
  return { ok: true, restored: true, next: 'node update.js apply pour rattraper le dépôt principal' };
}

// ---------- essai : le serveur démarre-t-il avec les données de la personne ? ----------
// Sur une COPIE de BRIEF_HOME (sans les gros dossiers), un autre port, aucun modèle, aucun collecteur.
async function smoke() {
  const errs = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-smoke-'));
  try {
    for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.js'))) await sh(process.execPath, ['--check', path.join(__dirname, f)]).catch((e) => errs.push(`${f} : ${e.message}`));
    for (const d of ['reflexes', 'views', 'actions']) { let fl = []; try { fl = fs.readdirSync(path.join(C.HOME, d)).filter((x) => x.endsWith('.js')); } catch {}
      for (const f of fl) await sh(process.execPath, ['--check', path.join(C.HOME, d, f)]).catch((e) => errs.push(`${d}/${f} (à toi) : ${e.message}`)); }
    if (errs.length) return { ok: false, errors: errs };
    const skip = new Set(['files', 'runs', 'work', 'index', '.git']);
    fs.cpSync(C.HOME, tmp, { recursive: true, filter: (src) => !skip.has(path.basename(src)) && !/\.(log|tmp)$/.test(src) });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const p = spawn(process.execPath, [path.join(__dirname, 'server.js')], { cwd: __dirname, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, BRIEF_HOME: tmp, BRIEF_PORT: String(port), BRIEF_HOST: '127.0.0.1', BRIEF_NO_JOBS: '1', BRIEF_NO_REFLEXES: '1', BRIEF_NO_BACKUP: '1', BRIEF_NO_UPDATE: '1', CLAUDE_BIN: '/usr/bin/false' } });
    let log = '', dead = false; p.stdout.on('data', (c) => (log += c)); p.stderr.on('data', (c) => (log += c)); p.on('exit', () => { dead = true; });
    try {
      let up = false;
      for (let i = 0; i < 40 && !dead && !up; i++) { await new Promise((r) => setTimeout(r, 500)); up = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false); }
      if (!up) errs.push('le serveur ne démarre pas : ' + log.trim().split('\n').slice(-6).join(' | ').slice(0, 600));
      else for (const u of ['/api/brief', '/api/me']) { const r = await fetch(`http://127.0.0.1:${port}${u}`).catch((e) => ({ ok: false, status: e.message })); if (!r.ok) errs.push(`${u} répond ${r.status}`); }
    } finally { p.kill('SIGKILL'); }
    return { ok: !errs.length, errors: errs };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- appliquer ----------
let busy = null;
function apply() { if (!busy) busy = doApply().finally(() => { busy = null; }); return busy; }
async function doApply() {
  const out = { at: new Date().toISOString(), ok: false, step: 'check' };
  const done = (o) => { Object.assign(out, o); const st = readJSON(STATE, {}); writeJSON(STATE, { ...st, last: out, ...(out.ok ? { behind: 0, incoming: [] } : {}) }); return out; };
  try {
    const c = await check(); if (!c.ok) return done({ error: c.error }); if (!c.remote) return done({ error: c.reason });
    if (!c.behind) return done({ ok: true, step: 'rien', upToDate: true });
    out.step = 'sauvegarde'; // les données et le patch des retouches partent d'abord dans le dépôt de sauvegarde
    const b = await require('./backup').run(); out.backup = b.ok ? (b.pushed ? 'poussée' : 'locale') : 'échec : ' + b.error;
    out.step = 'fusion';
    if (c.dirty) { await git('add', '-A'); await git(...(await ident()), 'commit', '-q', '-m', `Adaptations locales (${out.at.slice(0, 10)})`); }
    out.before = (await git('rev-parse', 'HEAD')).trim(); out.local = c.ahead + (c.dirty ? 1 : 0);
    try { await git(...(await ident()), 'merge', '-q', '--no-edit', UP); }
    catch (e) { const files = lines(await git('diff', '--name-only', '--diff-filter=U').catch(() => '')); await git('merge', '--abort').catch(() => {});
      return done({ needsAgent: true, why: 'conflit', conflicts: files, error: files.length ? `Le dépôt principal et tes retouches changent les mêmes lignes : ${files.join(', ')}` : e.message }); }
    out.step = 'essai';
    const s = await smoke();
    if (!s.ok) { await git('reset', '-q', '--hard', out.before); return done({ needsAgent: true, why: 'essai', errors: s.errors, error: 'La nouvelle version ne démarre pas avec tes données : ' + s.errors.join(' ; ').slice(0, 400) }); }
    await exportCore().catch(() => {});
    return done({ ok: true, step: 'fait', head: (await git('rev-parse', '--short', 'HEAD')).trim(), applied: c.incoming, restart: true });
  } catch (e) { return done({ error: e.message }); }
}
// Consigne de l'agent appelé en secours : il connaît la personne (mémoire) et ses retouches (ADAPTATIONS.md).
function agentPrompt(r) {
  return [`La mise à jour automatique du Brief n'a pas pu se faire seule (${r.why === 'conflit' ? 'conflit de fusion' : 'la nouvelle version ne démarre pas'}). Fais-la à la main, sans rien casser de ce que ${C.name} a adapté.`,
    `Dépôt du code : ${ROOT} (lis son CLAUDE.md d'abord). Données et réglages de ${C.name} : ${C.HOME} (ne pas modifier, sauf une vue ou un réflexe à adapter à la nouvelle version).`,
    r.conflicts && r.conflicts.length ? `Fichiers en conflit : ${r.conflicts.join(', ')}.` : '', r.errors ? `Erreurs de l'essai : ${r.errors.join(' ; ')}` : '',
    `Contexte à lire : ${path.join(C.MEMOIRE, 'profil.md')} (qui est la personne), ${path.join(CORE, 'ADAPTATIONS.md')} (pourquoi chaque retouche du cœur existe), ${path.join(CORE, 'local.patch')} (ces retouches).`,
    `Marche à suivre : 1) \`git -C ${ROOT} merge ${UP}\` ; 2) résous chaque conflit en gardant la nouveauté du dépôt principal ET l'intention de la retouche locale ; si les deux sont incompatibles, garde le dépôt principal pour tout ce qui touche à la sécurité (règles des agents, validation avant envoi, sauvegarde, mise à jour) et déplace la retouche vers ${C.HOME} (config.json, views/, reflexes/) quand c'est possible ; 3) \`node ${path.join(__dirname, 'update.js')} smoke\` doit répondre ok ; 4) commit local, jamais de push ; 5) ajoute une ligne datée dans ADAPTATIONS.md si une retouche a changé ; 6) \`node ${path.join(__dirname, 'update.js')} restart\`.`,
    `Si tu n'arrives pas à un essai vert, reviens à l'état d'avant (\`git merge --abort\` ou \`git reset --hard ${r.before || 'ORIG_HEAD'}\`) et explique ce qui bloque. Réponse finale : ce qui a changé pour ${C.name}, en trois lignes.`].filter(Boolean).join('\n');
}

// Relance le service, seulement si le service launchd de ce nom fait bien tourner CE dépôt.
async function restart() {
  if (process.env.BRIEF_RESTART === 'exit') { // conteneur : pas de launchd, la politique de relance de Docker fait le reste
    const pid = Number(readJSON(path.join(C.DATA, 'server.pid.json'), {}).pid); if (!pid) return { ok: false, manual: true, why: 'serveur introuvable : relance le conteneur' };
    setTimeout(() => { try { process.kill(pid, 'SIGTERM'); } catch {} }, 300); return { ok: true };
  }
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
  let txt = ''; try { txt = fs.readFileSync(plist, 'utf8'); } catch {}
  if (!txt.includes(path.join(__dirname, 'server.js'))) return { ok: false, manual: true, why: `le service ${LABEL} ne pointe pas sur ce dépôt : relance le serveur à la main` };
  spawn('launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
}

function start(notify = async () => {}) {
  if (!conf.enabled || process.env.BRIEF_NO_UPDATE) return;
  const tick = async () => { const r = await check().catch(() => null);
    if (r && r.isNew) notify({ title: 'Brief · mise à jour disponible', body: r.incoming.slice(0, 3).join(' · ') || `${r.behind} nouveauté(s)`, tag: 'update', url: '/#today' }).catch(() => {}); };
  setInterval(tick, Math.max(10, conf.checkMinutes) * 60000); setTimeout(tick, 45000);
}
// Ce que la page affiche : rien tant qu'il n'y a pas de nouveauté.
const view = () => { const s = readJSON(STATE, {}); return { behind: s.behind || 0, incoming: s.incoming || [], local: (s.ahead || 0) + (s.dirty ? 1 : 0), busy: !!busy, last: s.last || null }; };

module.exports = { check, apply, smoke, exportCore, restoreCore, restart, start, view, agentPrompt, ROOT };

if (require.main === module) {
  const cmd = process.argv[2];
  const f = { check, apply, smoke, export: exportCore, restore: restoreCore, restart }[cmd];
  (f ? f() : Promise.reject(new Error('Commandes : check | apply | smoke | export | restore | restart')))
    .then((r) => { console.log(JSON.stringify(r, null, 1)); if (r.ok === false) process.exit(1); }, (e) => { console.error(e.message); process.exit(1); });
}

// Le code d'un agent dans un chantier, sans modèle (idées reprises de T3 Code, nov. 2026) :
//   - photo des copies de travail avant et après chaque lancement, pour montrer le diff de CE lancement (ou de toute la
//     conversation) dans la vue Agents ;
//   - surveillance des PR ouvertes depuis le Brief : un appel `gh` toutes les 5 minutes tant qu'il y a une PR suivie,
//     et une alerte (carte « Attendent ta réponse » + notification) quand la CI échoue, qu'un relecteur répond, ou que la
//     PR est fusionnée ou fermée. Aucun modèle n'est réveillé : c'est toi qui décides de relancer l'agent.
// Utilisé par server.js. Données : data/watch.json.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const projects = require('./projects');

const PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`;
const exec = (bin, cwd, args, env) => new Promise((ok, ko) => execFile(bin, args, { cwd, env: { ...process.env, PATH, ...env }, maxBuffer: 64e6, timeout: 120000 },
  (e, out, err) => e ? ko(new Error(String(err || e.message).trim().slice(0, 300))) : ok(out)));
const git = (cwd, args, env) => exec('git', cwd, args, env);

// ---------- photos et diff ----------
// Photo d'une copie de travail = un arbre git avec les fichiers suivis ET les nouveaux fichiers (hors .gitignore), écrit
// dans un index temporaire : ni l'index, ni les fichiers, ni les branches de la copie ne bougent. Les arbres ne sont
// rattachés à aucune branche : git peut les effacer après deux semaines (le diff d'un vieux lancement disparaît alors).
async function snapRepo(dir) {
  const st = await git(dir, ['status', '--porcelain=v1', '-uall']);
  if (st.split('\n').length > 3000) throw new Error('trop de fichiers modifiés pour une photo'); // dossier de build oublié dans .gitignore
  const idx = (await git(dir, ['rev-parse', '--path-format=absolute', '--git-path', 'index'])).trim();
  const tmp = path.join(os.tmpdir(), `brief-idx-${process.pid}-${Math.random().toString(36).slice(2)}`);
  try {
    if (fs.existsSync(idx)) fs.copyFileSync(idx, tmp);
    const env = { GIT_INDEX_FILE: tmp };
    await git(dir, ['add', '-A'], env);
    const tree = (await git(dir, ['write-tree'], env)).trim();
    const head = (await git(dir, ['rev-parse', 'HEAD']).catch(() => '')).trim();
    const branch = (await git(dir, ['branch', '--show-current']).catch(() => '')).trim();
    return { tree, head, branch };
  } finally { fs.rmSync(tmp, { force: true }); }
}
// Copies de travail du chantier de la tâche (rien si la tâche n'a pas de chantier).
function reposOf(task) {
  const p = task && task.project && projects.get(task.project);
  return p ? p.repos.filter((r) => fs.existsSync(r.path)).map((r) => ({ repo: r.repo, path: r.path, base: r.base || p.base })) : [];
}
async function snapshot(task) {
  const out = [];
  for (const r of reposOf(task)) { try { out.push({ repo: r.repo, path: r.path, base: r.base, ...(await snapRepo(r.path)) }); } catch (e) { out.push({ repo: r.repo, path: r.path, error: e.message }); } }
  return out;
}
const MAX_PATCH = 400000;
// before / after : deux photos (listes par dépôt). after absent = l'état actuel (agent en cours).
async function diff(before, after, task) {
  if (!before || !before.length) return { repos: [], none: true };
  if (!after) after = await snapshot(task);
  const out = [];
  for (const a of before) {
    const b = after.find((x) => x.path === a.path); const r = { repo: a.repo, path: a.path, branch: (b && b.branch) || a.branch, files: [], patch: '' };
    if (a.error || !b || b.error) { r.error = a.error || (b && b.error) || 'copie introuvable'; out.push(r); continue; }
    if (a.tree === b.tree) { out.push(r); continue; }
    try {
      const num = await git(a.path, ['diff', '--numstat', '-M', a.tree, b.tree]);
      r.files = num.split('\n').filter(Boolean).map((l) => { const [ad, de, ...f] = l.split('\t'); return { path: f.join(' → '), add: ad === '-' ? null : Number(ad), del: de === '-' ? null : Number(de) }; });
      const patch = await git(a.path, ['diff', '-M', '--no-color', a.tree, b.tree]);
      r.patch = patch.length > MAX_PATCH ? patch.slice(0, MAX_PATCH) : patch; r.truncated = patch.length > MAX_PATCH;
      r.commits = a.head && b.head && a.head !== b.head ? Number((await git(a.path, ['rev-list', '--count', `${a.head}..${b.head}`]).catch(() => '0')).trim()) : 0;
    } catch (e) { r.error = /bad object|not a tree|unknown revision/i.test(e.message) ? 'photo effacée par git (lancement trop ancien)' : e.message; }
    out.push(r);
  }
  return { repos: out };
}

// Tout ce que le chantier a changé : la copie de travail (fichiers non commités et nouveaux compris) comparée au point où
// sa branche est partie de la branche de base. C'est ce que contiendrait la PR, quels que soient les échanges qui l'ont
// fait, même avant la première photo (tâche rattachée au chantier en cours de route).
async function chantierDiff(task) {
  const repos = reposOf(task); if (!repos.length) return { repos: [], none: true };
  const out = [];
  for (const r of repos) { const o = { repo: r.repo, path: r.path, files: [], patch: '' };
    try { const now = await snapRepo(r.path); o.branch = now.branch;
      const remote = (await git(r.path, ['remote']).catch(() => '')).split('\n').includes('origin');
      const baseRef = remote ? `origin/${r.base}` : r.base;
      const mb = (await git(r.path, ['merge-base', 'HEAD', baseRef])).trim();
      const num = await git(r.path, ['diff', '--numstat', '-M', mb, now.tree]);
      o.files = num.split('\n').filter(Boolean).map((l) => { const [ad, de, ...f] = l.split('\t'); return { path: f.join(' → '), add: ad === '-' ? null : Number(ad), del: de === '-' ? null : Number(de) }; });
      const patch = await git(r.path, ['diff', '-M', '--no-color', mb, now.tree]);
      o.patch = patch.length > MAX_PATCH ? patch.slice(0, MAX_PATCH) : patch; o.truncated = patch.length > MAX_PATCH;
      o.commits = Number((await git(r.path, ['rev-list', '--count', `${mb}..HEAD`]).catch(() => '0')).trim()); o.since = baseRef;
    } catch (e) { o.error = e.message.split('\n')[0]; }
    out.push(o); }
  return { repos: out };
}

// ---------- PR suivies ----------
const WATCH = path.join(require('./config').DATA, 'watch.json');
const readW = () => { try { return JSON.parse(fs.readFileSync(WATCH, 'utf8')); } catch { return []; } };
const writeW = (v) => { const tmp = `${WATCH}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 1)); fs.renameSync(tmp, WATCH); };
const PR_RE = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;
const prUrls = (text) => [...new Set(String(text || '').match(PR_RE) || [])];

async function prState(url) {
  const j = JSON.parse(await exec('gh', os.homedir(), ['pr', 'view', url, '--json', 'state,isDraft,title,author,statusCheckRollup,reviews,comments']));
  const checks = j.statusCheckRollup || [], me = (j.author || {}).login;
  const bad = checks.some((c) => ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(c.conclusion) || ['FAILURE', 'ERROR'].includes(c.state));
  const wait = checks.some((c) => (c.status && c.status !== 'COMPLETED') || ['PENDING', 'EXPECTED'].includes(c.state));
  const others = (list) => (list || []).filter((x) => x.author && x.author.login !== me && !/\[bot\]$|^github-actions$/.test(x.author.login));
  const reviews = others(j.reviews), comments = others(j.comments);
  return { state: j.state, draft: j.isDraft, title: j.title, ci: bad ? 'FAILURE' : wait ? 'PENDING' : checks.length ? 'SUCCESS' : null,
    reviews: reviews.length, comments: comments.length, lastBy: [...reviews, ...comments].map((x) => x.author.login).pop() || null,
    lastReview: reviews.length ? { who: reviews[reviews.length - 1].author.login, state: reviews[reviews.length - 1].state } : null };
}
// Suivre une PR. root : la conversation d'agent qui l'a créée (sa carte passera dans « Attendent ta réponse »).
async function watch(url, info) {
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url)) throw new Error('lien de PR invalide');
  const list = readW(); let w = list.find((x) => x.url === url);
  if (!w) { w = { url, since: new Date().toISOString(), alerts: [] }; list.push(w); }
  Object.assign(w, info, { active: true });
  try { w.last = await prState(url); w.checked = new Date().toISOString(); } catch (e) { w.error = e.message; }
  writeW(list); return w;
}
function unwatch(url) { const list = readW(), w = list.find((x) => x.url === url); if (w) { w.active = false; writeW(list); } return { ok: true }; }
function seen(url) { const list = readW(), w = list.find((x) => x.url === url); if (w) { w.seenAt = new Date().toISOString(); writeW(list); } return { ok: true }; }
const list = () => readW();

// Passage de surveillance : compare avec l'état précédent, alerte seulement sur ce qui a changé.
let polling = false;
async function poll(onAlert) {
  if (polling) return; polling = true;
  try {
    const all = readW();
    for (const w of all.filter((x) => x.active)) {
      let s; try { s = await prState(w.url); } catch (e) { w.error = e.message; continue; }
      const p = w.last || {}, said = [];
      if (s.ci === 'FAILURE' && p.ci !== 'FAILURE') said.push('La CI a échoué');
      if (s.reviews > (p.reviews || 0) && s.lastReview) said.push(`${s.lastReview.who} a ${{ APPROVED: 'approuvé la PR', CHANGES_REQUESTED: 'demandé des changements', COMMENTED: 'relu la PR' }[s.lastReview.state] || 'relu la PR'}`);
      else if (s.comments > (p.comments || 0)) said.push(`Nouveau commentaire de ${s.lastBy || 'quelqu’un'}`);
      if (s.state === 'MERGED') { said.push('PR fusionnée'); w.active = false; } else if (s.state === 'CLOSED') { said.push('PR fermée'); w.active = false; }
      w.last = s; w.checked = new Date().toISOString(); delete w.error;
      if (said.length) { const a = { at: w.checked, text: said.join(' · '), done: !w.active }; w.alerts = [...(w.alerts || []), a].slice(-20); onAlert && onAlert(w, a); }
    }
    writeW(all);
  } finally { polling = false; }
}
function start(onAlert) { setInterval(() => { if (readW().some((x) => x.active)) poll(onAlert).catch((e) => console.error('Surveillance des PR : ' + e.message)); }, 5 * 60000); }

module.exports = { snapshot, diff, chantierDiff, reposOf, prUrls, watch, unwatch, seen, list, poll, start };

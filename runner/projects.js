// Chantiers du Brief (fichier et code nommés « projects » : un chantier = l'ancien « projet »).
// Vocabulaire : un DÉPÔT est le code d'une app ou d'un outil (repo git, permanent) ; un CHANTIER est un objectif de code
// dans un ou plusieurs dépôts, sur sa propre branche et dans sa propre copie de travail (worktree), qui finit par une PR
// ou un merge ; une TÂCHE est une action ponctuelle, qui appartient parfois à un chantier.
// Aucun modèle ici : recensement des dépôts du Mac, création des copies de travail, état git, rattachement des tâches
// par mots-clés, premier push vers un dépôt GitHub privé.
// Utilisé par server.js, store.js et tools/project.js (ligne de commande pour les agents et les routines).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HOME = process.env.HOME;
const C = require('./config');
const PC = C.cfg.projects || {}; // réglages des chantiers dans config.json : roots, worktrees, newRepos, defaultRepos
const DATA = C.DATA, FILE = path.join(DATA, 'projects.json'), LOGS = path.join(DATA, 'projects');
const exp = (p) => String(p).replace(/^~(?=$|\/)/, HOME);
const ROOT = exp(PC.worktrees || path.join(HOME, 'Documents', 'chantiers')); // copies de travail : ~/Documents/chantiers/<chantier>/<dépôt>
const NEW_REPOS = exp(PC.newRepos || path.join(HOME, 'Documents'));           // nouveaux dépôts : ~/Documents/<nom>
const SCAN = [path.join(HOME, 'Documents'), HOME];       // où chercher les dépôts (3 niveaux sous Documents, 1 sous ~)
const STATUSES = ['active', 'paused', 'done'];

const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const write = (v) => { fs.mkdirSync(DATA, { recursive: true }); const tmp = `${FILE}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 1)); fs.renameSync(tmp, FILE); };
const now = () => new Date().toISOString();
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (cwd, ...args) => { try { return git(cwd, ...args); } catch { return null; } };
const tilde = (p) => p.replace(HOME, '~');

const list = () => read();
const get = (id) => read().find((p) => p.id === id) || null;
const active = () => read().filter((p) => p.status === 'active');

// ---------- dépôts du Mac ----------
// Dépôts git « principaux » (.git est un dossier ; ni copie de travail, ni sous-module, ni dépôt rangé dans un autre).
let repoCache = null;
function repos(fresh) {
  if (repoCache && !fresh && Date.now() - repoCache.at < 5 * 60000) return repoCache.list;
  const found = [], skip = /^(node_modules|Library|\.Trash|chantiers|projets|build|Pods|DerivedData)$/;
  const walk = (dir, depth) => { let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (ents.some((e) => e.name === '.git' && e.isDirectory())) { found.push(dir); return; } // on ne descend pas dans un dépôt
    if (depth <= 0) return;
    for (const e of ents) if (e.isDirectory() && !e.name.startsWith('.') && !skip.test(e.name)) walk(path.join(dir, e.name), depth - 1); };
  walk(SCAN[0], 3); for (const e of fs.readdirSync(HOME, { withFileTypes: true })) if (e.isDirectory() && !e.name.startsWith('.') && !['Documents', 'Library', 'Applications', 'Desktop', 'Downloads', 'Movies', 'Music', 'Pictures', 'Public'].includes(e.name)) walk(path.join(HOME, e.name), 1);
  const list = [...new Set(found)].map((d) => { const url = tryGit(d, 'remote', 'get-url', 'origin');
    return { name: path.basename(d), path: d, remote: url ? url.replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '') : null,
      base: defaultBranch(d), group: !d.startsWith(path.join(HOME, 'Documents') + path.sep) ? 'Perso' : path.relative(path.join(HOME, 'Documents'), path.dirname(d)).split(path.sep)[0] || 'Documents' }; })
    .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  repoCache = { at: Date.now(), list }; return list;
}
function defaultBranch(d) { const h = tryGit(d, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'); if (h) return h.replace(/^origin\//, '');
  for (const b of ['develop', 'main', 'master']) if (tryGit(d, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`)) return b;
  return tryGit(d, 'branch', '--show-current') || 'main'; }
const hasRemote = (d) => !!tryGit(d, 'remote', 'get-url', 'origin');

// ---------- création ----------
// opts : { name, description, keywords: [..], repos: [chemin d'un dépôt existant, …], newRepo: 'nom' (crée ~/Documents/<nom>),
//          direct: bool (un seul dépôt : travailler dans le dépôt lui-même, sans copie à part), base, branch }
function create(opts) {
  const name = String(opts.name || '').trim(); if (!name) throw new Error('nom manquant');
  const all = read(); let id = slug(name) || 'chantier'; while (all.some((p) => p.id === id)) id += '-2';
  const branch = String(opts.branch || `feature/${id}`).replace(/[^\w./-]/g, '');
  let paths = (opts.repos || []).map(String);
  if (!paths.length && !opts.newRepo) paths = (PC.defaultRepos || []).map(exp);
  if (!paths.length && !opts.newRepo) throw new Error('aucun dépôt indiqué (repos), et pas de defaultRepos dans config.json');
  const known = new Map(repos(true).map((r) => [r.path, r]));
  for (const p of paths) if (!known.has(p)) throw new Error(`dépôt inconnu : ${p}`);
  if (opts.direct && (paths.length !== 1 || opts.newRepo)) throw new Error('le travail direct ne vaut que pour un seul dépôt existant');
  const made = [], created = [];
  try {
    if (opts.newRepo) { // nouveau dépôt : git init, un README, premier commit ; pas de remote tant qu'on n'a pas poussé
      const rname = slug(opts.newRepo) || id, dir = path.join(NEW_REPOS, rname);
      if (fs.existsSync(dir)) throw new Error(`le dossier existe déjà : ${tilde(dir)}`);
      fs.mkdirSync(dir, { recursive: true }); created.push(dir);
      git(dir, 'init', '-q', '-b', 'main');
      fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n\n${opts.description || ''}\n`);
      fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.DS_Store\n.env\n*.log\n');
      git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', `Création du dépôt ${rname}`);
      made.push({ repo: rname, path: dir, main: dir, base: 'main', direct: true, created: true }); repoCache = null;
    }
    for (const main of paths) {
      const r = known.get(main), base = String(opts.base || r.base).replace(/[^\w./-]/g, '');
      if (opts.direct) { made.push({ repo: r.name, path: main, main, base, direct: true }); continue; }
      const dir = path.join(ROOT, id, r.name);
      if (fs.existsSync(dir)) throw new Error(`le dossier existe déjà : ${tilde(dir)}`);
      const remote = hasRemote(main); if (remote) git(main, 'fetch', '--quiet', 'origin', base);
      const exists = tryGit(main, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`) || (remote && tryGit(main, 'ls-remote', '--heads', 'origin', branch));
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      if (exists) { if (remote) tryGit(main, 'fetch', '--quiet', 'origin', branch); git(main, 'worktree', 'add', dir, branch); } // branche existante : on la reprend
      else git(main, 'worktree', 'add', '-b', branch, dir, remote ? `origin/${base}` : base);
      made.push({ repo: r.name, path: dir, main, base });
      // ce que git ne versionne pas mais dont le build a besoin
      for (const f of ['local.properties', '.env', '.env.local']) if (fs.existsSync(path.join(main, f)) && !fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(main, f), path.join(dir, f));
      if (fs.existsSync(path.join(main, 'keystores'))) for (const f of fs.readdirSync(path.join(main, 'keystores')))
        if (!fs.existsSync(path.join(dir, 'keystores', f))) { fs.mkdirSync(path.join(dir, 'keystores'), { recursive: true }); fs.symlinkSync(path.join(main, 'keystores', f), path.join(dir, 'keystores', f)); }
      if (fs.existsSync(path.join(main, 'node_modules')) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(path.join(main, 'node_modules'), path.join(dir, 'node_modules'));
      if (fs.existsSync(path.join(dir, '.gitmodules'))) git(dir, 'submodule', 'update', '--init', '--recursive', '--quiet');
    }
  } catch (e) { // on défait ce qui a été créé pour ne pas laisser un chantier à moitié fait
    for (const m of made) if (!m.direct) tryGit(m.main, 'worktree', 'remove', '--force', m.path);
    for (const d of created) fs.rmSync(d, { recursive: true, force: true });
    throw new Error(`création impossible : ${String(e.stderr || e.message).trim().split('\n').slice(-2).join(' ')}`);
  }
  const words = [...new Set([...(opts.keywords || []), name].map((k) => String(k).trim()).filter(Boolean))].slice(0, 20);
  const p = { id, name, description: String(opts.description || '').slice(0, 2000), keywords: words, status: 'active', branch: made.every((m) => m.direct) ? null : branch,
    base: made[0].base, created: now(), repos: made.map(({ repo, path: pp, main, base, direct, created: c }) => ({ repo, path: pp, main, base, ...(direct ? { direct: true } : {}), ...(c ? { created: true } : {}) })) };
  all.push(p); write(all); return p;
}

// ---------- premier push : dépôt GitHub privé ----------
// Pousse la branche de chaque copie du chantier. Un dépôt sans remote reçoit d'abord un dépôt GitHub PRIVÉ (jamais public),
// créé avec gh sous le compte connecté. Renvoie ce qui a été fait, dépôt par dépôt.
function push(id) {
  const p = get(id); if (!p) throw new Error('chantier inconnu');
  return p.repos.map((r) => { const main = r.main || r.path, out = { repo: r.repo };
    if (!hasRemote(main)) {
      execFileSync('gh', ['repo', 'create', r.repo, '--private', '--source', main, '--remote', 'origin', '--description', String(p.description || p.name).slice(0, 300)], { encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
      out.createdRemote = tryGit(main, 'remote', 'get-url', 'origin'); repoCache = null;
      if (!r.direct) tryGit(main, 'push', '-u', 'origin', r.base); // la branche de base existe aussi sur GitHub, pour les PR
    }
    const br = tryGit(r.path, 'branch', '--show-current'); if (!br) throw new Error(`${r.repo} : pas de branche courante`);
    git(r.path, 'push', '-u', 'origin', br); out.pushed = br; return out; });
}

function update(id, patch) {
  const all = read(), i = all.findIndex((p) => p.id === id); if (i < 0) throw new Error('projet inconnu : ' + id);
  const p = { ...all[i] };
  if (STATUSES.includes(patch.status)) p.status = patch.status;
  if (typeof patch.description === 'string') p.description = patch.description.slice(0, 2000);
  if (Array.isArray(patch.keywords)) p.keywords = patch.keywords.map(String).map((k) => k.trim()).filter(Boolean).slice(0, 20);
  if (typeof patch.name === 'string' && patch.name.trim()) p.name = patch.name.trim();
  p.updated = now(); all[i] = p; write(all); return p;
}

// ---------- état git de chaque worktree (rapide, sans réseau) ----------
function gitState(p) {
  return p.repos.map((r) => { if (!fs.existsSync(r.path)) return { ...r, missing: true };
    const st = tryGit(r.path, 'status', '--porcelain=v1', '-b') || '', lines = st.split('\n'), head = lines[0] || '';
    const ahead = Number((/ahead (\d+)/.exec(head) || [])[1] || 0), behind = Number((/behind (\d+)/.exec(head) || [])[1] || 0);
    const last = tryGit(r.path, 'log', '-1', '--format=%h %ad %s', '--date=short') || '';
    const base = r.base || p.base, main = r.main || r.path, remote = hasRemote(main);
    const vs = r.direct ? null : tryGit(r.path, 'rev-list', '--count', `${remote ? 'origin/' : ''}${base}..HEAD`);
    return { ...r, base, remote: remote ? tryGit(main, 'remote', 'get-url', 'origin').replace(/^.*github\.com[:/]/, '').replace(/\.git$/, '') : null, branch: tryGit(r.path, 'branch', '--show-current'), changed: lines.slice(1).filter(Boolean).length, ahead, behind, commits: Number(vs || 0), last }; });
}

// ---------- rattacher une tâche à un projet (système 1 : mots-clés, pas de modèle) ----------
// Renvoie { id, score, why } si un seul projet actif ressort clairement, sinon null. Un mot-clé de plus de 3 lettres
// trouvé en entier dans le texte compte 2, un mot du nom 1 ; il faut au moins 2 et une avance nette sur le second.
const norm = (s) => ' ' + String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9#-]+/g, ' ') + ' ';
function match(text) {
  const t = norm(text); if (t.trim().length < 3) return null;
  const scored = active().map((p) => { let score = 0; const why = [];
    for (const k of p.keywords || []) { const n = norm(k).trim(); if (n.length > 3 && t.includes(` ${n} `)) { score += 2; why.push(k); } }
    for (const w of norm(p.name).trim().split(' ')) if (w.length > 4 && t.includes(` ${w} `) && !why.includes(w)) { score += 1; why.push(w); }
    if (p.branch && t.includes(norm(p.branch).trim())) { score += 3; why.push(p.branch); }
    return { id: p.id, score, why }; }).sort((a, b) => b.score - a.score);
  const [a, b] = scored; if (!a || a.score < 2 || (b && b.score >= a.score - 1)) return null;
  return a;
}

// ---------- ce qu'on dit à un agent qui travaille dans un chantier ----------
function brief(p) {
  const cli = `node ${path.join(__dirname, 'tools', 'project.js')}`;
  const copies = p.repos.filter((r) => !r.direct), direct = p.repos.filter((r) => r.direct);
  const lines = [`Chantier « ${p.name} » (${p.id}) : ${p.description || 'pas de description'}`];
  const mainOf = (r) => r.main || ((repos().find((x) => x.name === r.repo) || {}).path) || '';
  if (copies.length) lines.push(`Travaille uniquement dans ${copies.length > 1 ? 'ses copies' : 'sa copie'} de travail, jamais dans ${copies.length > 1 ? 'les dépôts principaux' : 'le dépôt principal'} (${copies.map((r) => tilde(mainOf(r))).filter(Boolean).join(', ')}) ni dans la copie d'un autre chantier :`,
    ...copies.map((r) => `- ${r.repo} : ${r.path} (branche ${p.branch}, partie de ${r.base || p.base})`));
  if (direct.length) lines.push(`Ce chantier travaille directement dans le dépôt, sans copie à part :`, ...direct.map((r) => `- ${r.repo} : ${r.path} (branche ${r.base || 'main'})`),
    `Ce dépôt peut faire tourner un service en direct (ex. un dashboard) : vérifie après chaque changement que le service fonctionne encore, et préviens si un redémarrage est nécessaire.`);
  lines.push(`Pour pousser : \`${cli} push ${p.id}\` (au premier push d'un dépôt qui n'a pas de GitHub, il crée un dépôt GitHub privé). Ne crée jamais de dépôt public, et ne pousse que si la demande le prévoit.`,
    `Avant de modifier, regarde \`git status\` : un autre agent du même chantier a pu laisser du travail en cours.`);
  return lines.join('\n');
}

const view = () => read().map((p) => ({ ...p, git: gitState(p) }));

module.exports = { ROOT, STATUSES, list, get, active, create, update, match, brief, gitState, view, repos, push };

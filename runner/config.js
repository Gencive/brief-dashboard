// Configuration d'une personne. Tout ce qui lui est propre vit dans BRIEF_HOME (~/.brief par défaut) :
//   config.json        qui elle est, ses périmètres, ses collecteurs, ses intégrations
//   memoire/           profil.md, ton.md, tri.md, playbooks/ : ce que le Brief apprend d'elle
//   reflexes/*.js      ses réflexes système 1 (surveillance sans modèle), voir reflexes.js
//   views/*.js         ses vues à elle, chargées par la page
//   data/              tâches, lancements, signaux… (jamais dans le dépôt du code ; sauvegardé chaque nuit, voir backup.js)
// Le code du runner (ce dossier) est commun à tous et ne contient rien de personnel.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = path.resolve(process.env.BRIEF_HOME || path.join(os.homedir(), '.brief'));
const DATA = path.join(HOME, 'data');
const MEMOIRE = path.join(HOME, 'memoire');
const TEMPLATE = path.join(__dirname, 'template');

const DEFAULTS = {
  user: { name: '', email: '', role: '', company: '', about: '' },
  port: 8790,
  // Périmètres d'une tâche : le premier est celui par défaut.
  scopes: [
    { id: 'travail', label: 'Travail', hint: 'travail : appli, équipe, release' },
    { id: 'perso', label: 'Perso', hint: 'perso : maison, famille, achats, santé, ce tableau Brief lui-même' },
  ],
  slackWorkspace: '',
  // Profils Chrome connectés : [{ label, id, use }]. Vide : l'agent demande lequel utiliser.
  chrome: [],
  // Règles en plus pour chaque agent (une par ligne).
  agentRules: [],
  // Collecteurs en lecture seule : { nom: { hours: [9, 14], prompt: "…" } }. Voir jobs.js.
  jobs: {},
  // Agenda dont les invitations se gèrent avec un agent limité à l'agenda (connecteur Google Calendar).
  calendarLabel: 'Google',
  integrations: { maison: null }, // { api: 'http://127.0.0.1:8787', todos: '/chemin/todos.json' } pour un dashboard maison
  backup: { enabled: true, hour: 3 }, // sauvegarde de nuit de BRIEF_HOME dans un dépôt git à part (backup.js)
  update: { enabled: true, branch: 'main', checkMinutes: 60 }, // nouveautés du dépôt principal (update.js)
  // Menu de la personne : `menu` = entrées affichées, dans l'ordre (ids du cœur : today, board, agents, code, android,
  // journal ; ou l'id d'une de ses vues) ; null = tout. `home` = vue ouverte à l'arrivée.
  // Accueil : `stats` = tuiles de chiffres, dans l'ordre (cœur : board, agents, prs, android ; ou l'id d'un Brief.stat à
  // elle) ; `today` = blocs, dans l'ordre (cœur : inbox, focus, digest, agenda ; ou l'id d'un Brief.card à elle).
  // null = ceux du cœur qui correspondent à son menu, puis les siens.
  ui: { menu: null, home: 'today', stats: null, today: null },
};

function merge(a, b) {
  if (Array.isArray(a) || Array.isArray(b) || typeof a !== 'object' || typeof b !== 'object' || !a || !b) return b === undefined ? a : b;
  const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o;
}
function load() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw new Error(`config.json illisible (${path.join(HOME, 'config.json')}) : ${e.message}`); }
  return merge(DEFAULTS, raw);
}

// Premier lancement : crée BRIEF_HOME et y copie le gabarit (mémoire vide, config d'exemple).
function init() {
  for (const d of [HOME, DATA, MEMOIRE, path.join(MEMOIRE, 'playbooks'), path.join(HOME, 'reflexes'), path.join(HOME, 'views'), path.join(HOME, 'actions')]) fs.mkdirSync(d, { recursive: true });
  const copy = (src, dst) => { if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst); };
  for (const f of ['profil.md', 'ton.md', 'tri.md']) copy(path.join(TEMPLATE, 'memoire', f), path.join(MEMOIRE, f));
  copy(path.join(TEMPLATE, 'config.example.json'), path.join(HOME, 'config.json'));
}
init();
const cfg = load();

const name = cfg.user.name || "l'utilisateur";
const desc = [cfg.user.role, cfg.user.company].filter(Boolean).join(' chez ');
const who = desc ? `${name} (${desc})` : name;
const scopeIds = cfg.scopes.map((s) => s.id);

function chromeRule() {
  if (!cfg.chrome.length) return '- Chrome : si plusieurs profils sont connectés et que le bon n\'est pas évident, demande lequel utiliser.';
  return `- Chrome : ${cfg.chrome.length} profil(s) connecté(s). Choisis toi-même avec select_browser, par identifiant, sans demander : ${cfg.chrome.map((c) => `${c.label}${c.use ? ` (${c.use})` : ''} ${c.id}`).join(' ; ')}.`;
}
const extraRules = () => (cfg.agentRules || []).map((r) => `- ${r}`).join('\n');

module.exports = {
  HOME, DATA, MEMOIRE, TEMPLATE, cfg, name, who, email: cfg.user.email,
  scopes: cfg.scopes, scopeIds, defaultScope: scopeIds[0] || 'travail',
  scopeHints: () => cfg.scopes.map((s) => `"${s.id}" (${s.hint || s.label})`).join(', '),
  chromeRule, extraRules, maison: cfg.integrations && cfg.integrations.maison,
  // Ce que la page a le droit de savoir (rien de secret).
  public: () => ({ user: { name: cfg.user.name, role: cfg.user.role, company: cfg.user.company }, scopes: cfg.scopes, ui: cfg.ui, maison: !!(cfg.integrations && cfg.integrations.maison) }),
};

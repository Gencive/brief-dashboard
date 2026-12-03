// Stockage des tâches, meetings et features du Brief (fichiers JSON dans data/).
// Partagé par le serveur et par tools/tasks.js (utilisé par les routines Claude).
'use strict';
const fs = require('fs');
const path = require('path');

const C = require('./config');
const DATA = C.DATA;
const F = { tasks: path.join(DATA, 'tasks.json'), meetings: path.join(DATA, 'meetings.json'), features: path.join(DATA, 'features.json') };
// « dropped » : supprimée (doublon, inutile). Elle disparaît des vues mais reste dans le fichier, avec la raison en note.
const STATUSES = ['todo', 'doing', 'waiting', 'done', 'dropped'];
const SCOPES = C.scopeIds;

const read = (f, d = []) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const write = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 1)); fs.renameSync(tmp, f); };
const now = () => new Date().toISOString();
const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const tasks = () => read(F.tasks);
function clean(p, base = {}) {
  const t = { ...base };
  for (const k of ['title', 'context', 'prompt', 'label', 'due', 'origin', 'todoId']) if (typeof p[k] === 'string') t[k] = p[k].slice(0, 20000);
  if (p.source && typeof p.source === 'object') t.source = { label: String(p.source.label || ''), url: /^https:\/\//.test(p.source.url || '') ? p.source.url : '' };
  if (STATUSES.includes(p.status)) { if (p.status === 'done' && t.status !== 'done') t.doneAt = now(); if (p.status !== 'done') delete t.doneAt; t.status = p.status; }
  if (SCOPES.includes(p.scope)) t.scope = p.scope;
  if ([1, 2, 3].includes(Number(p.urgency))) t.urgency = Number(p.urgency);
  if (p.due === null) delete t.due;
  // projet : un id de data/projects.json, ou null pour détacher. `projectWhy` dit d'où vient le rattachement.
  if (p.project === null) { delete t.project; delete t.projectWhy; }
  else if (typeof p.project === 'string' && require('./projects').get(p.project)) { t.project = p.project; t.projectWhy = typeof p.projectWhy === 'string' ? p.projectWhy.slice(0, 200) : 'à la main'; }
  return t;
}
function add(p) {
  const list = tasks(); if (!p.title) throw new Error('titre manquant');
  let id = p.id || `t-${slug(p.title)}`; while (list.some((x) => x.id === id)) id += '-2';
  const t = clean({ status: 'todo', scope: C.defaultScope, urgency: 2, origin: 'manuel', ...p }, { id, created: now(), notes: [] });
  // Rattachement automatique à un projet actif (mots-clés, sans modèle) quand l'appelant n'a rien dit.
  if (p.project === undefined) { try { const m = require('./projects').match([t.title, t.context, p.note].filter(Boolean).join(' '));
    if (m) { t.project = m.id; t.projectWhy = `mots-clés : ${m.why.join(', ')}`; } } catch {} }
  if (t.prompt) t.promptOriginal = t.prompt;
  if (p.note) t.notes.push({ at: now(), text: String(p.note) });
  t.updated = now(); list.push(t); write(F.tasks, list); return t;
}
function update(id, p) {
  const list = tasks(); const i = list.findIndex((x) => x.id === id); if (i < 0) throw new Error('tâche inconnue : ' + id);
  const t = clean(p, list[i]);
  if (p.resetPrompt) t.prompt = t.promptOriginal;
  if (typeof p.prompt === 'string' && !list[i].promptOriginal) t.promptOriginal = p.prompt;
  if (p.note) (t.notes ||= []).push({ at: now(), text: String(p.note).slice(0, 2000) });
  t.updated = now(); list[i] = t; write(F.tasks, list); return t;
}
const meetings = () => read(F.meetings);
function addMeeting(m) { const list = meetings(); if (m.url && list.some((x) => x.url === m.url)) return null;
  const row = { date: m.date, title: m.title, recap: m.recap || '', decisions: m.decisions || '', actions: m.actions || '', url: m.url || '' };
  list.push(row); list.sort((a, b) => a.date.localeCompare(b.date)); write(F.meetings, list); return row; }
const features = () => read(F.features);
function setFeature(f) { const list = features(); const i = list.findIndex((x) => x.feature === f.feature);
  if (i < 0) list.push(f); else list[i] = { ...list[i], ...f }; write(F.features, list); return f; }

module.exports = { DATA, STATUSES, SCOPES, read, write, tasks, add, update, meetings, addMeeting, features, setFeature };

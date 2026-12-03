// Rappels et surveillances de la barre « Demande », sans modèle (système 1).
//   Rappel : « rappelle-moi vendredi de relancer Hugo », « demain 14h », « dans 2 heures », « tous les lundis à 9h ».
//     À l'heure dite : notification sur le téléphone + tâche urgente dans le Brief ; un rappel récurrent se replanifie.
//   Surveillance de PR : « préviens-moi quand la PR de Camille est mergée » -> la PR est confiée à code.js (CI, relecture,
//     fusion : carte et notification), retrouvée par `gh` (auteur, numéro ou mots du titre), sans modèle.
//   Surveillance de réponse : « dis-moi quand Inès répond » -> vérifiée par le collecteur « À répondre » à chaque relevé.
// Données : data/reminders.json, data/watches.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const C = require('./config');
const DATA = C.DATA, RFILE = path.join(DATA, 'reminders.json'), WFILE = path.join(DATA, 'watches.json');
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } };
const write = (f, v) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(f + '.tmp', f); };
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// Minuscules sans accents, MÊME LONGUEUR que le texte d'origine (pour retirer les morceaux de date du texte).
const foldKeep = (s) => [...String(s)].map((c) => c.normalize('NFD')[0].toLowerCase()).join('').replace(/[’]/g, "'");

// ---------- dates en français ----------
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const fmt = (d) => d.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(':', ' h ').replace(/ h 00$/, ' h');
// Renvoie { at: Date, repeat, rest } ; rest = le texte sans les mots de date (ce qu'il faut rappeler).
function parseWhen(text, now = new Date()) {
  const src = String(text), cut = []; let f = foldKeep(src); // morceaux à retirer
  // un morceau reconnu est effacé (remplacé par des espaces) : la règle suivante ne peut pas le relire
  const take = (re) => { const m = re.exec(f); if (m) { cut.push([m.index, m.index + m[0].length]); f = f.slice(0, m.index) + ' '.repeat(m[0].length) + f.slice(m.index + m[0].length); } return m; };
  let h = null, mi = 0, day = null, repeat = null, exact = null;
  const dans = take(/\bdans (\d+|une?|deux|trois) ?(minutes?|min|heures?|h|jours?|semaines?)\b/);
  if (dans) { const n = /^\d+$/.test(dans[1]) ? +dans[1] : { un: 1, une: 1, deux: 2, trois: 3 }[dans[1]] || 1, u = dans[2];
    exact = new Date(now.getTime() + n * (/^m/.test(u) ? 60e3 : /^h/.test(u) ? 3600e3 : /^j/.test(u) ? 864e5 : 7 * 864e5));
    exact.unit = u; }
  const t = take(/\b(?:a|vers|pour|des)?\s*(\d{1,2})\s*(?:h|heures?|:)\s*(\d{2})?\b/);
  if (t) { h = +t[1]; mi = t[2] ? +t[2] : 0; }
  if (take(/\b(?:a )?midi\b/)) { h = 12; mi = 0; }
  if (take(/\bce soir\b/)) { day = 0; h ??= 19; }
  if (take(/\bce matin\b/)) { day = 0; h ??= 9; }
  if (take(/\bcet? ?(?:apres[- ]?midi|aprem)\b/)) { day = 0; h ??= 14; }
  const every = take(/\b(?:tous les|toutes les|chaque) (jours?|matins?|soirs?|semaines?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)\b/);
  if (every) { const w = every[1].replace(/s$/, '');
    if (/^(jour|matin|soir)$/.test(w)) { repeat = { every: 'day' }; h ??= w === 'soir' ? 19 : 9; }
    else if (w === 'semaine') repeat = { every: 'week', dow: now.getDay() };
    else repeat = { every: 'week', dow: DAYS.indexOf(w) }; }
  if (take(/\bapres[- ]demain\b/)) day = 2; else if (take(/\bdemain\b/)) day = 1; else if (take(/\baujourd'hui\b/)) day = 0;
  if (take(/\bla semaine prochaine\b/)) { day = ((8 - now.getDay()) % 7) || 7; h ??= 9; } // lundi prochain
  const wd = !repeat && take(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)( prochain)?\b/);
  if (wd) { const target = DAYS.indexOf(wd[1]); let diff = (target - now.getDay() + 7) % 7; if (diff === 0 || wd[2]) diff = diff || 7; day = diff; }
  const dm = take(/\ble (\d{1,2})(?:er)? (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/) || take(/\ble (\d{1,2})\/(\d{1,2})\b/);
  let at;
  if (exact) { at = exact; if (!/^m|^h/.test(exact.unit)) at.setHours(h ?? 9, h != null ? mi : 0, 0, 0); }
  else if (repeat) { at = new Date(now); at.setHours(h ?? 9, h != null ? mi : 0, 0, 0);
    if (repeat.every === 'week') { let diff = (repeat.dow - now.getDay() + 7) % 7; at.setDate(at.getDate() + diff); }
    if (at <= now) at.setDate(at.getDate() + (repeat.every === 'day' ? 1 : 7)); }
  else if (dm) { const month = isNaN(+dm[2]) ? MONTHS.indexOf(dm[2]) : +dm[2] - 1; at = new Date(now.getFullYear(), month, +dm[1], h ?? 9, h != null ? mi : 0);
    if (at < now) at.setFullYear(at.getFullYear() + 1); }
  else if (day != null || h != null) { at = new Date(now); at.setDate(at.getDate() + (day || 0)); at.setHours(h ?? 9, h != null ? mi : 0, 0, 0);
    if (at <= now && day == null) at.setDate(at.getDate() + 1); } // « à 14h » déjà passé : demain
  else return null;
  if (repeat && h != null) repeat.h = h, repeat.m = mi; else if (repeat) repeat.h = at.getHours(), repeat.m = at.getMinutes();
  // le reste : sans les mots de date ni la formule de départ
  let rest = src; for (const [a, b] of cut.sort((x, y) => y[0] - x[0])) rest = rest.slice(0, a) + ' ' + rest.slice(b);
  rest = rest.replace(/^\s*(rappelle[- ]moi|rappelle moi|fais[- ]moi penser|pense à me rappeler|rappel)\s*/i, '').replace(/^\s*(de |d'|d’|à |qu'|qu’|que |pour )/i, '')
    .replace(/\s+([,.;!?])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s,:;-]+|[\s,:;-]+$/g, '');
  return { at, repeat, rest: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

// ---------- rappels ----------
const reminders = () => read(RFILE);
function addReminder(text, now = new Date()) {
  const w = parseWhen(text, now); if (!w) return null;
  const r = { id: id(), text: w.rest || text, at: w.at.toISOString(), repeat: w.repeat, created: now.toISOString(), active: true };
  const all = reminders(); all.push(r); write(RFILE, all);
  return { ...r, when: (w.repeat ? (w.repeat.every === 'day' ? 'tous les jours' : 'tous les ' + DAYS[w.repeat.dow] + 's') + ` à ${String(w.repeat.h).padStart(2, '0')} h${w.repeat.m ? String(w.repeat.m).padStart(2, '0') : ''}` : fmt(w.at)) };
}
function cancelReminder(rid) { const all = reminders(), r = all.find((x) => x.id === rid); if (r) { r.active = false; write(RFILE, all); } return { ok: !!r }; }
// À appeler chaque minute : renvoie les rappels arrivés à échéance (et replanifie les récurrents).
function due(now = new Date()) {
  const all = reminders(), out = [];
  for (const r of all) { if (!r.active || new Date(r.at) > now) continue; out.push({ ...r });
    if (r.repeat) { const n = new Date(r.at); do n.setDate(n.getDate() + (r.repeat.every === 'day' ? 1 : 7)); while (n <= now); r.at = n.toISOString(); } else { r.active = false; r.firedAt = now.toISOString(); } }
  if (out.length) write(RFILE, all); return out;
}

// ---------- surveillances ----------
const watches = () => read(WFILE);
const gh = (args) => new Promise((ok, ko) => execFile('gh', args, { timeout: 30000 }, (e, so) => (e ? ko(e) : ok(so))));
const MY_LOGINS = ((C.cfg.github && C.cfg.github.logins) || []).map((l) => String(l).toLowerCase()).filter(Boolean); // ses identifiants GitHub, pour « ma PR »
const REPOS = (C.cfg.github && C.cfg.github.repos) || []; // dépôts GitHub « owner/nom » où chercher une PR à surveiller
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Trouve la PR visée : « PR 4331 », « la PR de Camille », « ma PR transcript ». Renvoie { pr, others } ou null.
async function findPr(text) {
  const f = fold(text), n = /\b(?:pr|pull request|#)\s*#?(\d{3,6})\b/.exec(f);
  const prs = [];
  for (const repo of REPOS) { try { for (const p of JSON.parse(await gh(['pr', 'list', '-R', repo, '--state', 'open', '--limit', '60', '--json', 'number,title,author,url,updatedAt']))) prs.push({ ...p, repo }); } catch {} }
  if (n) { const p = prs.find((x) => String(x.number) === n[1]); if (p) return { pr: p, others: [] }; }
  const mine = /\b(ma|mes|mon) (pr|pull)/.test(f);
  const words = f.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['quand', 'mergee', 'merge', 'mergée', 'fusionnee', 'relue', 'review', 'previens', 'moi', 'dis', 'est', 'sera'].includes(w));
  const scored = prs.map((p) => { const who = fold(`${p.author.login} ${p.author.name || ''}`), title = fold(p.title); let s = 0;
    if (mine && MY_LOGINS.some((l) => who.includes(l))) s += 3;
    for (const w of words) { if (who.split(/\s+/).some((x) => x.startsWith(w))) s += 4; if (title.includes(w)) s += 1; }
    return { p, s }; }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || b.p.updatedAt.localeCompare(a.p.updatedAt));
  if (!scored.length) return null;
  return { pr: scored[0].p, others: scored.slice(1, 4).filter((x) => x.s === scored[0].s).map((x) => x.p) };
}
async function addWatch(text, work) {
  const f = fold(text);
  if (/\b(pr|pull request|merge|mergee|fusionn|relue|review|ci\b)/.test(f)) {
    const r = await findPr(text); if (!r) return { ok: false, said: 'Je n’ai pas trouvé la PR. Donne son numéro (« PR 4331 »).' };
    await work.watch(r.pr.url, { from: 'demande', wish: text });
    const w = { id: id(), kind: 'pr', text, url: r.pr.url, title: r.pr.title, created: new Date().toISOString(), active: true }; const all = watches(); all.push(w); write(WFILE, all);
    return { ok: true, watchId: w.id, said: `Je surveille la PR #${r.pr.number} « ${r.pr.title} » (${r.pr.author.name || r.pr.author.login}) : CI, relecture et fusion`, others: r.others.map((p) => ({ number: p.number, title: p.title, url: p.url })) };
  }
  const who = /\bquand ([a-zà-ÿ-]+) (?:me )?(?:repond|ecrit|a repondu|reviendra|revient|valide|confirme)/i.exec(f);
  if (who) { const name = who[1].charAt(0).toUpperCase() + who[1].slice(1);
    const w = { id: id(), kind: 'reply', person: name, text, created: new Date().toISOString(), active: true }; const all = watches(); all.push(w); write(WFILE, all);
    return { ok: true, watchId: w.id, said: `Je te préviens quand ${name} te répond (vérifié à chaque relevé de messages : 9, 11, 14, 16 et 18 h)` }; }
  return { ok: false, said: 'Je ne sais pas encore surveiller ça (PR, CI d’une PR, ou réponse de quelqu’un).' };
}
const replyWatches = () => watches().filter((w) => w.active && w.kind === 'reply');
function closeWatch(wid, hit) { const all = watches(), w = all.find((x) => x.id === wid); if (w) { w.active = false; w.hit = hit || null; w.closedAt = new Date().toISOString(); write(WFILE, all); } return w; }

module.exports = { parseWhen, addReminder, cancelReminder, due, reminders, addWatch, findPr, replyWatches, closeWatch, watches, fmt };

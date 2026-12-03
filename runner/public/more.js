// Suite de la page Brief (chargé juste avant le script principal de index.html, dont il utilise les outils : h, $, api, data…).
// Contient : journal des actions et coût d'un agent, capture rapide, recherche globale, vue « À répondre », agenda actionnable,
// Métriques en direct, revue de la semaine. Chaque fonction est appelée par index.html, qui vérifie d'abord qu'elle existe.
'use strict';

// ---------- petits outils ----------
const euro = (usd) => usd == null ? '' : (usd < 0.01 ? '< 0,01' : usd.toFixed(2).replace('.', ',')) + ' $';
const dur = (ms) => { if (!ms) return ''; const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`; };
// Usage : les agents tournent sur l'abonnement, on montre donc des tokens (envoyés + reçus, hors cache relu) et la part du quota.
const used = (t) => t ? (t.in || 0) + (t.out || 0) + (t.cacheWrite || 0) : 0;
const fmtTok = (n) => !n ? '' : n < 1000 ? `${n} tokens` : n < 1e6 ? `${Math.round(n / 1000)} k tokens` : `${(n / 1e6).toFixed(1).replace('.', ',')} M tokens`;
const tokText = (t) => fmtTok(used(t));
const tokTitle = (t) => t ? `Envoyés ${t.in + t.cacheWrite}, reçus ${t.out}, relus du cache ${t.cacheRead}` : '';
const costText = (r) => [r.model && (MODEL_FR[r.model] || r.model).split(' (')[0], tokText(r.tokens)].filter(Boolean).join(' · ');
const pct = (x) => Math.round((x || 0) * 100) + ' %';
const resetAt = (iso) => { if (!iso) return ''; const d = new Date(iso), same = d.toDateString() === new Date().toDateString(); return (same ? 'à ' : d.toLocaleDateString('fr-FR', { weekday: 'long' }) + ' à ') + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
// Quota de l'abonnement, tel que Claude Code l'a annoncé au dernier lancement.
function renderPlan() {
  const p = data.plan || {}, box = $('#planBox'); box.hidden = !(p.fiveHour || p.week); if (box.hidden) return;
  // une fenêtre dont l'heure de remise à zéro est passée est repartie de zéro : l'ancien chiffre ne vaut plus rien
  const bar = (label, w) => { if (!w) return null; const over = w.resetsAt && Date.parse(w.resetsAt) < Date.now(), u = over ? 0 : w.used;
    return h('div', { class: 'quota' + (u >= 0.9 ? ' bad' : u >= 0.7 ? ' warn' : '') }, h('div', { class: 'ql' }, h('span', {}, label), h('b', {}, over ? '…' : pct(u))),
      h('div', { class: 'qb' }, h('i', { style: `width:${Math.min(100, Math.round(u * 100))}%` })), h('div', { class: 'qr' }, over ? 'repartie, relevé en cours' : 'repart ' + resetAt(w.resetsAt))); };
  box.title = 'Cliquer pour relever maintenant';
  box.onclick = async () => { try { await api('/api/plan/refresh', { method: 'POST' }); toast('Relevé du quota en cours'); setTimeout(load, 6000); } catch (e) { toast('Échec : ' + e.message); } };
  box.replaceChildren(...[h('b', { class: 'qt' }, 'Abonnement Claude'), bar('5 heures', p.fiveHour), bar('Semaine', p.week), h('div', { class: 'qr' }, p.refreshing ? 'relevé en cours…' : 'relevé ' + ago(p.at))].filter(Boolean));
}

const busy = async (btn, fn) => { btn.disabled = true; btn.classList.add('busy'); try { await fn(); } catch (e) { toast('Échec : ' + e.message); } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } } };

// ---------- journal des actions d'un agent ----------
// « Ce que l'agent a fait » : la liste vient du serveur (commandes, fichiers, agenda, tickets, brouillons, routines, Chrome).
function actionsEl(r, max) {
  const list = (r && r.actions) || []; if (!list.length) return null;
  const shown = max ? list.slice(0, max) : list, rest = list.length - shown.length;
  return h('div', { class: 'didlist' }, h('b', {}, `Ce que l’agent a fait (${list.length})`),
    h('ul', {}, shown.map((a) => h('li', {}, a)), rest > 0 ? h('li', { class: 'more' }, `et ${rest} autre${rest > 1 ? 's' : ''} : voir la réponse complète`) : null));
}

// ---------- ce qui tourne encore côté serveur (pour revenir chercher le résultat) ----------
function morePending() {
  return (data.plan || {}).refreshing || (data.github || {}).refreshing || Object.values(data.jobs || {}).some((j) => j.running) || Object.values(data.agenda || {}).some((a) => a.status === 'running')
    || ((data.inbox || {}).items || []).some((x) => x.sent && x.sent.status === 'running');
}

// ---------- capture rapide ----------
function initMore() {
  const form = $('#capture'), input = $('#captureInput');
  form.addEventListener('submit', async (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return input.focus();
    await busy($('#captureBtn'), async () => { await demande(text); input.value = ''; }); });
  $('#q').addEventListener('input', renderSearch);
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); const v = e.target.value.trim(); e.target.value = ''; e.target.dispatchEvent(new Event('input')); demande(v); return; } if (e.key === 'Escape') { e.target.value = ''; e.target.dispatchEvent(new Event('input')); e.target.blur(); } });
  document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); $('#q').focus(); $('#q').select(); } });
  initFiles();
  // zones de texte qui grandissent avec leur contenu (réponse à un agent, prompt, envoi, réponse proposée)
  document.addEventListener('input', (e) => { const ta = e.target; if (ta.tagName === 'TEXTAREA' && ta.closest('.follow, .prompt, .sendbox, .inb, .annot-foot')) autoGrow(ta); });
  document.addEventListener('focusin', (e) => { if (e.target.tagName === 'TEXTAREA' && e.target.closest('.follow')) autoGrow(e.target); });
  loadAsks();
  $('#learnReflect').addEventListener('click', (e) => busy(e.currentTarget, async () => { await api('/api/memoire/reflect', { method: 'POST' }); toast('Réflexion lancée (une minute environ)'); setTimeout(loadLearn, 1500); }));
  $('#projNew').addEventListener('click', () => { projFormOpen = !projFormOpen; renderProjects(); });
  $('#weekSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; weekOff = Number(b.dataset.w); document.querySelectorAll('#weekSeg button').forEach((c) => c.classList.toggle('on', c === b)); renderWeek(); });
}
function renderMore() { renderInbox(); renderPrs(); renderLive(); renderWeek(); renderSearch(); renderPlan(); renderProjects(); loadLearn(); renderDemande(); }

// ---------- recherche globale : tâches, réponses d'agents, meetings, résumés, messages à répondre ----------
function renderSearch() {
  const box = $('#results'), q = $('#q').value.trim().toLowerCase(); box.hidden = q.length < 2; if (box.hidden) return;
  const snip = (text) => { const s = String(text || ''), i = s.toLowerCase().indexOf(q); if (i < 0) return null; const a = Math.max(0, i - 50); return (a ? '…' : '') + s.slice(a, i + q.length + 90).replace(/\s+/g, ' ') + (i + q.length + 90 < s.length ? '…' : ''); };
  const groups = [['Tâches', []], ['Réponses d’agents', []], ['Meetings', []], ['Brief du jour', []], ['À répondre', []]];
  for (const t of data.tasks || []) {
    const hit = snip(t.title) ? (t.context || '') : snip(t.context) || snip((t.notes || []).map((n) => n.text).join(' · '));
    if (snip(t.title) || hit) groups[0][1].push({ title: t.title, text: hit || '', tag: STATUS.find((x) => x[0] === t.status)[1], go: () => drawer(t) });
    for (const r of t.runs || []) { const s = snip(r.result) || snip(r.digest && r.digest.summary); if (s) groups[1][1].push({ title: t.title, text: s, tag: ago(r.ended || r.started), go: () => drawer(t) }); }
  }
  for (const m of data.meetings || []) { const s = snip(m.title) ? m.recap : snip(m.recap) || snip(m.decisions) || snip(m.actions); if (s) groups[2][1].push({ title: m.title, text: s, tag: m.date, go: () => setView('meetings') }); }
  for (const x of data.sections || []) { const s = snip(x.title) ? x.text : snip(x.text); if (s) groups[3][1].push({ title: x.title, text: s, go: () => setView('digest') }); }
  for (const x of (data.inbox || {}).items || []) { const s = snip(x.from) || snip(x.subject) ? x.excerpt : snip(x.excerpt); if (s) groups[4][1].push({ title: `${x.from} · ${x.subject || ''}`, text: s, go: () => setView('inbox') }); }
  const total = groups.reduce((n, g) => n + g[1].length, 0);
  box.replaceChildren(h('div', { class: 'cardh' }, h('h2', {}, total ? `${total} résultat${total > 1 ? 's' : ''}` : 'Aucun résultat'), h('div', { class: 'right' }, h('button', { class: 'linkbtn', onclick: () => { $('#q').value = ''; $('#q').dispatchEvent(new Event('input')); } }, 'Fermer'))),
    ...groups.filter((g) => g[1].length).map(([name, list]) => h('div', { class: 'rgroup' }, h('div', { class: 'day' }, `${name} (${list.length})`),
      list.slice(0, 6).map((r) => h('button', { class: 'ritem', onclick: () => { r.go(); } }, h('b', {}, r.title), r.tag ? h('span', { class: 'src' }, ' · ' + r.tag) : null, h('p', {}, r.text))))));
}

// ---------- vue « À répondre » ----------
function renderInbox() {
  const inbox = data.inbox || { items: [] }, job = (data.jobs || {}).inbox || {}, items = inbox.items || [], open = items.filter((x) => !(x.sent && x.sent.status === 'done'));
  const badge = $('#navInbox'); badge.textContent = open.length; badge.hidden = !open.length; $('#inboxN').textContent = open.length; $('#inboxCard').classList.toggle('quiet', !items.length);
  $('#inboxMeta').textContent = job.running ? 'Relevé en cours…' : job.at ? `Slack et Gmail, relevé ${ago(job.at)}` : `Pas encore de relevé. Passages à ${(job.hours || []).join(' h, ')} h en semaine, ou « Actualiser ».`;
  const btn = $('#inboxRefresh'); btn.disabled = !!job.running; btn.classList.toggle('busy', !!job.running);
  btn.onclick = () => busy(btn, async () => { await api('/api/jobs/inbox/run', { method: 'POST' }); toast('Relevé lancé (une à trois minutes)'); await load(); });
  const box = $('#inboxList'); box.replaceChildren();
  if (job.error) box.append(h('div', { class: 'empty' }, 'Le dernier relevé a échoué : ' + job.error));
  for (const x of items) box.append(inboxCard(x));
  if (!items.length && !job.error) box.append(h('div', { class: 'empty' }, job.at ? 'Personne n’attend de réponse. ' + (inbox.notes || '') : 'Rien pour l’instant.'));
}
function inboxCard(x) {
  const key = 'inbox:' + x.id, ta = h('textarea', { rows: '3' }); ta.value = drafts.has(key) ? drafts.get(key) : (x.sent ? x.sent.text : x.proposed) || '';
  ta.addEventListener('input', () => drafts.set(key, ta.value));
  const slack = x.source === 'slack', st = x.sent, done = st && st.status === 'done';
  const dismiss = async () => { await api('/api/inbox/dismiss', { method: 'POST', body: { id: x.id } }); drafts.delete(key); await load(); };
  return h('div', { class: 'card inb' + (x.urgent ? ' urgent' : '') },
    h('div', { class: 'agh' }, h('span', { class: 'st ' + (slack ? 'run' : 'today') }, slack ? 'Slack' : 'Mail'), h('b', {}, x.from), x.urgent ? h('span', { class: 'st urgent' }, 'Aujourd’hui') : null,
      h('span', { class: 'when' }, x.when && !isNaN(Date.parse(x.when)) ? ago(x.when) : '', safeUrl(x.url) ? ' · ' : '', safeUrl(x.url) ? ext(x.url, 'Ouvrir') : '')),
    x.subject ? h('p', { class: 'agq' }, x.subject) : null, h('p', { class: 'agsum' }, x.excerpt),
    done ? h('div', { class: 'digest' }, h('b', {}, slack ? 'Envoyé. ' : 'Brouillon créé. '), st.result) : ta,
    st && st.status === 'running' ? h('p', { class: 'agnext' }, slack ? 'Envoi en cours…' : 'Création du brouillon…') : null,
    st && ['error', 'stopped'].includes(st.status) ? h('p', { class: 'agnext', style: 'color:var(--red)' }, 'Échec : ' + (st.result || 'réessaie')) : null,
    h('div', { class: 'agact' },
      done ? h('button', { class: 'pill outline sm', onclick: dismiss }, 'Retirer de la liste') : h('button', { class: 'pill primary sm', disabled: (st && st.status === 'running') || null,
        onclick: (e) => busy(e.currentTarget, async () => { await api('/api/inbox/send', { method: 'POST', body: { id: x.id, text: ta.value } }); drafts.delete(key); toast(slack ? 'Envoi en cours' : 'Brouillon en préparation'); await load(); }) }, slack ? 'Envoyer sur Slack' : 'Créer le brouillon Gmail'),
      done ? null : h('button', { class: 'linkbtn', onclick: (e) => busy(e.currentTarget, async () => { await api('/api/tasks/quick', { method: 'POST', body: { text: `Répondre à ${x.from} : ${x.subject || ''}. ${x.excerpt}` } }); await dismiss(); toast('Passé en tâche'); }) }, 'En faire une tâche'),
      done ? null : h('button', { class: 'linkbtn', onclick: dismiss }, 'Ignorer')));
}

// ---------- vue « PR » : à relire, et l'état des miennes ----------
const DAY = 864e5;
function prChips(p, mineList) {
  const c = (cls, text, title) => h('span', { class: 'prc ' + cls, title: title || '' }, text), out = [];
  if (p.draft) out.push(c('mute', 'Brouillon'));
  if (p.ci === 'SUCCESS') out.push(c('ok', 'CI OK')); else if (p.ci === 'FAILURE' || p.ci === 'ERROR') out.push(c('bad', 'CI en échec')); else if (p.ci === 'PENDING' || p.ci === 'EXPECTED') out.push(c('wait', 'CI en cours'));
  if (mineList) {
    const approved = p.reviews.filter((r) => r.state === 'APPROVED').map((r) => r.who), changes = p.reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.who);
    if (changes.length) out.push(c('bad', 'Changements demandés par ' + changes.join(', ')));
    if (p.decision === 'APPROVED') out.push(c('ok', 'Approuvée' + (approved.length ? ' par ' + approved.join(', ') : '')));
    else if (approved.length) out.push(c('ok', 'Approuvée par ' + approved.join(', ')));
    if (p.requested.length) out.push(c('wait', 'Attend ' + p.requested.join(', ')));
    else if (!p.reviews.length && !p.draft) out.push(c('bad', 'Aucun relecteur demandé'));
    const commented = p.reviews.filter((r) => r.state === 'COMMENTED').map((r) => r.who); if (commented.length && !changes.length) out.push(c('mute', 'Commentée par ' + commented.join(', ')));
    if (p.decision === 'APPROVED' && p.ci === 'SUCCESS' && !p.threads) out.push(c('ok', 'Prête à fusionner'));
  } else {
    if (p.again) out.push(c('wait', 'Nouveaux commits depuis ta relecture'));
    else if (p.myReview === 'CHANGES_REQUESTED') out.push(c('mute', 'Tu as demandé des changements'));
    const others = p.reviews.filter((r) => r.who !== data.github.login && r.state === 'APPROVED').map((r) => r.who); if (others.length) out.push(c('ok', 'Déjà approuvée par ' + others.join(', ')));
  }
  if (p.threads) out.push(c('wait', `${p.threads} discussion${p.threads > 1 ? 's' : ''} ouverte${p.threads > 1 ? 's' : ''}`));
  return out;
}
function prRow(p, mineList) {
  const age = Math.floor((Date.now() - Date.parse(p.created)) / DAY);
  const meta = [`${p.repo} #${p.number}`, mineList ? null : p.author, `mise à jour ${ago(p.updated)}`, age >= 14 ? `ouverte depuis ${age >= 60 ? Math.round(age / 30) + ' mois' : age + ' jours'}` : null, p.size ? `${p.size.toLocaleString('fr-FR')} lignes` : null].filter(Boolean).join(' · ');
  const review = mineList ? null : h('button', { class: 'linkbtn', title: 'Crée une tâche et lance un agent qui lit la PR et te prépare tes remarques (il ne publie rien sur GitHub)', onclick: (e) => busy(e.currentTarget, async () => {
    const t = await api('/api/tasks', { method: 'POST', body: { title: `Relire ${p.repo} #${p.number} : ${p.title}`.slice(0, 160), scope: DEF_SCOPE, urgency: 2, context: `PR de ${p.author} : ${p.url}`, label: 'Préparer la relecture',
      prompt: `Prépare ma relecture de la PR ${p.url} (« ${p.title} », de ${p.author}).\nLis la description, le diff et les discussions avec gh (gh pr view ${p.number} -R ${p.fullRepo} --comments, gh pr diff ${p.number} -R ${p.fullRepo}) ; si besoin, regarde le code autour dans un worktree, jamais dans mon checkout en cours.\nLivrable : en 3 phrases ce que fait la PR, puis les points à vérifier ou à discuter, du plus important au moins important, avec fichier et ligne, et ce qui peut casser ailleurs (autres apps ou modules qui dépendent de ce code).\nNe publie rien sur GitHub : pas de commentaire, pas d'approbation. Je relis et je poste moi-même.` } });
    await load(); const made = byId(t.id); if (made) { await run(made); drawer(byId(t.id) || made); } }) }, 'Préparer la relecture');
  return h('div', { class: 'pr' }, h('a', { class: 'prt', href: p.url, target: '_blank', rel: 'noopener' }, p.title), h('p', { class: 'prm' }, meta), h('div', { class: 'prs' }, ...prChips(p, mineList), review));
}
function renderPrs() {
  const g = data.github || { toReview: [], mine: [] }, badge = $('#navPrs'); if (!badge) return;
  badge.textContent = g.toReview.length; badge.hidden = !g.toReview.length;
  $('#prsMeta').textContent = g.error && !g.at ? 'GitHub ne répond pas : ' + g.error : g.at ? `PR ouvertes et actives depuis le ${new Date(g.since + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}. Relevé ${ago(g.at)}, toutes les 3 minutes quand la page est ouverte.` : 'Lecture de GitHub…';
  const btn = $('#prsRefresh'); btn.onclick = () => busy(btn, async () => { await api('/api/github/refresh', { method: 'POST' }); await load(); });
  const fill = (box, n, list, mineList, none) => { $(n).textContent = list.length; $(box).replaceChildren(...(list.length ? list.map((p) => prRow(p, mineList)) : [h('p', { class: 'src' }, g.at ? none : '…')])); };
  fill('#prsReview', '#prsReviewN', g.toReview, false, 'Personne ne t’attend pour une relecture.');
  fill('#prsMine', '#prsMineN', g.mine, true, 'Aucune PR ouverte récemment.');
}

// ---------- agenda actionnable ----------
const SCOPE_OF = (note) => (SCOPE.perso && /perso/i.test(note || '') ? 'perso' : DEF_SCOPE);
function eventActions(e, isToday) {
  const d = new Date(data.date + 'T12:00'); if (!isToday) d.setDate(d.getDate() + 1); const date = d.toLocaleDateString('sv-SE');
  const st = (data.agenda || {})[[date, e.time, e.title].join('|')];
  const respond = (response) => (ev) => busy(ev.currentTarget, async () => { await api('/api/agenda/respond', { method: 'POST', body: { title: e.title, time: e.time, date, note: e.note, response } }); toast('Réponse en cours'); await load(); });
  const prepare = (ev) => busy(ev.currentTarget, async () => {
    const t = await api('/api/tasks', { method: 'POST', body: { title: `Préparer : ${e.title}`, scope: SCOPE_OF(e.note), due: date, urgency: isToday ? 1 : 2, context: `Meeting du ${fmtDay(date)} à ${e.time}. ${e.note || ''}`, label: 'Préparer le meeting',
      prompt: `Prépare-moi pour le meeting « ${e.title} » du ${date} à ${e.time}.\nRassemble vite : le dernier meeting Granola avec les mêmes personnes ou sur le même sujet, mes tâches ouvertes qui le concernent (dans ~/maison-dashboard/brief : node tools/tasks.js list --open), les fils Slack récents avec les participants, et la description de l'invitation dans l'agenda.\nLivrable : 4 à 6 phrases. De quoi il retourne, où on en était, ce qu'on attendra de moi, ce que j'ai encore d'ouvert avec ces personnes, une question à poser si utile.` } });
    await load(); const made = byId(t.id); if (made) { await run(made); drawer(byId(t.id) || made); } });
  return h('div', { class: 'evact' },
    st && st.status === 'running' ? h('span', { class: 'src' }, 'Réponse en cours…') : st && st.status === 'done' ? h('span', { class: 'src ok' }, st.result || 'Répondu') : st ? h('span', { class: 'src', style: 'color:var(--red)' }, 'Échec : ' + (st.result || 'réessaie')) : null,
    e.tentative && !(st && ['running', 'done'].includes(st.status)) ? [h('button', { class: 'evbtn', onclick: respond('accepted') }, 'Accepter'), h('button', { class: 'evbtn', onclick: respond('declined') }, 'Décliner')] : null,
    h('button', { class: 'evbtn ghosty', title: 'Lance un agent qui prépare ce meeting', onclick: prepare }, 'Préparer'));
}

// ---------- Métriques en direct ----------
function renderLive() {
  const box = $('#liveBox'), live = data.androidLive, job = (data.jobs || {}).android || {};
  const btn = h('button', { class: 'pill outline sm', disabled: job.running || null, onclick: (e) => busy(e.currentTarget, async () => { await api('/api/jobs/android/run', { method: 'POST' }); toast('Relevé lancé (deux à cinq minutes)'); await load(); }) }, 'Actualiser');
  if (job.running) btn.classList.add('busy');
  const head = h('div', { class: 'cardh' }, h('h2', {}, 'En direct'), h('span', { class: 'src' }, job.running ? 'relevé en cours…' : job.at ? `relevé ${ago(job.at)}${tokText(job.tokens) ? ' · ' + tokText(job.tokens) : ''}` : 'pas encore de relevé'), h('div', { class: 'right' }, btn));
  if (!live) return box.replaceChildren(head, h('p', { class: 'src' }, job.error ? 'Le dernier relevé a échoué : ' + job.error : `Chiffres du jour (RevenueCat, Crashlytics, Amplitude), relevés à ${(job.hours || []).join(' h, ')} h en semaine, ou à la demande.`));
  const table = (cols, rows) => h('div', { style: 'overflow-x:auto' }, h('table', { class: 'ftable' }, h('tr', {}, cols.map((c) => h('th', {}, c))), rows));
  box.replaceChildren(...[head, h('p', { style: 'margin:0 0 12px' }, h('b', {}, (live.verdict || '') + '. '), live.summary || ''),
    h('div', { class: 'metrics' }, (live.metrics || []).map((x) => h('div', { class: 'metric' }, h('span', {}, x.label), h('b', {}, x.value), x.delta ? h('span', { class: 'd' + (x.bad ? ' bad' : '') }, x.delta) : null))),
    (live.funnel || []).length ? h('div', { class: 'livesec' }, h('h3', {}, 'Essais et conversions'), h('ul', { class: 'funnel' }, live.funnel.map((x) => h('li', {}, h('b', {}, x.label + ' : '), x.value, x.delta ? h('span', {}, x.delta) : null)))) : null,
    (live.crashes || []).length ? h('div', { class: 'livesec' }, h('h3', {}, 'Crashs qui touchent le plus d’utilisateurs (7 jours)'), table(['Problème', 'Utilisateurs', 'Version'], live.crashes.map((c) => h('tr', {}, h('td', {}, safeUrl(c.url) ? ext(c.url, c.title) : c.title), h('td', {}, c.users || ''), h('td', {}, c.version || ''))))) : null,
    (live.versions || []).length ? h('div', { class: 'livesec' }, h('h3', {}, 'Versions les plus utilisées'), table(['Version', 'Part des actifs', 'Sans crash', ''], live.versions.map((v) => h('tr', {}, h('td', {}, h('b', {}, v.version)), h('td', {}, v.share || ''), h('td', {}, v.crashFree || ''), h('td', { style: 'color:var(--soft)' }, v.note || ''))))) : null,
    live.notes ? h('div', { class: 'foot' }, live.notes) : null].filter(Boolean));
}

// ---------- revue de la semaine ----------
let weekOff = 0;
function renderWeek() {
  const now = new Date(), start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + 7 * weekOff);
  const end = new Date(start); end.setDate(end.getDate() + 7); const inWeek = (iso) => { const t = Date.parse(iso || 0); return t >= start && t < end; };
  const tasks = data.tasks || [], done = tasks.filter((t) => t.status === 'done' && inWeek(t.doneAt)).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const created = tasks.filter((t) => inWeek(t.created)), late = tasks.filter((t) => t.status !== 'done' && t.due && t.due < today());
  const stale = tasks.filter((t) => t.status !== 'done' && !t.kind && Date.parse(t.updated || t.created || 0) < Date.now() - 7 * 864e5 && !late.includes(t));
  const runs = tasks.flatMap((t) => (t.runs || []).filter((r) => inWeek(r.started)).map((r) => ({ ...r, task: t })));
  const tok = runs.reduce((n, r) => n + used(r.tokens), 0), reread = runs.reduce((n, r) => n + ((r.tokens || {}).cacheRead || 0), 0), time = runs.reduce((n, r) => n + (r.durationMs || 0), 0), plan = data.plan || {};
  const byModel = {}; for (const r of runs) { const k = r.model || 'fable'; (byModel[k] ||= { n: 0, cost: 0 }); byModel[k].n++; byModel[k].cost += r.cost || 0; }
  const acted = runs.reduce((n, r) => n + ((r.actions || []).length), 0);
  $('#weekMeta').textContent = `Du ${start.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} au ${new Date(end - 864e5).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.`;
  const tile = (label, value, sub) => h('div', { class: 'metric' }, h('span', {}, label), h('b', {}, value), sub ? h('span', { class: 'd', style: 'color:var(--soft);font-weight:500' }, sub) : null);
  const row = (t, extra) => h('div', { class: 'wrow' }, h('span', { class: 'mini s-' + t.scope }, (SCOPE[t.scope] || ['··'])[0]), h('button', { class: 'tasklink', onclick: () => drawer(t) }, t.title), extra ? h('span', { class: 'src' }, extra) : null);
  const list = (title, items, empty, extra) => h('div', { class: 'card' }, h('div', { class: 'cardh' }, h('h2', {}, title), h('span', { class: 'count' }, items.length)), items.length ? items.slice(0, 25).map((t) => row(t, extra(t))) : h('div', { class: 'empty' }, empty));
  const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
  $('#weekBody').replaceChildren(
    h('div', { class: 'metrics big' }, tile('Terminées', done.length, Object.keys(SCOPE).map((s) => { const n = done.filter((t) => t.scope === s).length; return n ? `${n} ${SCOPE[s][1]}` : null; }).filter(Boolean).join(' · ')),
      tile('Créées', created.length, created.length > done.length ? 'plus que de terminées' : 'la liste ne grossit pas'), tile('En retard', late.length, late.length ? 'à replanifier ou finir' : 'rien'),
      tile('Agents lancés', runs.length, Object.entries(byModel).map(([m, v]) => `${v.n} ${(MODEL_FR[m] || m).split(' (')[0]}`).join(' · ')), tile('Tokens utilisés', (fmtTok(tok) || '0').replace(' tokens', ''), [reread ? `+ ${fmtTok(reread).replace(' tokens', '')} relus du cache` : '', dur(time) ? dur(time) + ' de travail' : ''].filter(Boolean).join(' · ')),
      plan.week ? tile('Quota de la semaine', pct(plan.week.used), 'repart ' + resetAt(plan.week.resetsAt)) : null, tile('Actions faites', acted, 'par les agents')),
    h('div', { class: 'wgrid' }, list('Terminées cette semaine', done, 'Rien de terminé sur cette période.', (t) => day(t.doneAt)),
      h('div', { class: 'col' }, list('En retard', late, 'Aucune tâche en retard.', (t) => 'prévue le ' + fmtDay(t.due)), list('Sans mouvement depuis 7 jours', stale, 'Rien ne traîne.', (t) => STATUS.find((x) => x[0] === t.status)[1]))),
    // Une ligne par tâche (le détail de chaque lancement est dans la vue Agents) : où sont partis le temps et les tokens.
    (() => { const by = new Map(); for (const r of runs) { const x = by.get(r.task.id) || { task: r.task, n: 0, ms: 0, tok: 0, act: 0, models: new Set(), last: '' };
        x.n++; x.ms += r.durationMs || 0; x.tok += used(r.tokens); x.act += (r.actions || []).length; if (r.model) x.models.add((MODEL_FR[r.model] || r.model).split(' (')[0]); if (r.started > x.last) x.last = r.started; by.set(r.task.id, x); }
      const rows = [...by.values()].sort((a, b) => b.tok - a.tok);
      return h('div', { class: 'card' }, h('div', { class: 'cardh' }, h('h2', {}, 'Agents par tâche'), h('span', { class: 'count' }, rows.length)),
        rows.length ? h('div', { style: 'overflow-x:auto' }, h('table', { class: 'ftable' }, h('tr', {}, ['Tâche', 'Lancements', 'Modèles', 'Durée', 'Tokens', 'Actions'].map((c) => h('th', {}, c))),
          rows.slice(0, 20).map((x) => h('tr', {}, h('td', {}, h('button', { class: 'tasklink', style: 'font-size:13px', onclick: () => drawer(x.task) }, x.task.title)), h('td', {}, x.n),
            h('td', {}, [...x.models].join(', ')), h('td', {}, dur(x.ms)), h('td', {}, (fmtTok(x.tok) || '').replace(' tokens', '')), h('td', {}, x.act || ''))))) : h('div', { class: 'empty' }, 'Aucun agent lancé sur cette période.')); })());
}

// ---------- fichiers joints à une tâche ----------
// Photos, vidéos, PDF… envoyés au Mac et rangés avec la tâche ; l'agent reçoit leurs chemins à chaque lancement ou réponse.
const sizeFr = (n) => n < 1024 ? `${n} o` : n < 1048576 ? `${Math.round(n / 1024)} Ko` : n < 1073741824 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${(n / 1073741824).toFixed(2).replace('.', ',')} Go`;
const fileUrl = (t, name) => `/api/tasks/${encodeURIComponent(t.id)}/files/${encodeURIComponent(name)}`;
let uploading = null; // { name, done, total, index, count }
function uploadOne(t, file, onProgress) { return new Promise((ok, ko) => { const x = new XMLHttpRequest();
  x.open('POST', `/api/tasks/${encodeURIComponent(t.id)}/files`); x.setRequestHeader('X-Filename', encodeURIComponent(file.name || 'fichier')); x.setRequestHeader('Content-Type', 'application/octet-stream');
  x.upload.onprogress = (e) => onProgress(e.loaded, e.total || file.size);
  x.onload = () => { if (x.status === 200) return ok(); let msg = x.status; try { msg = JSON.parse(x.responseText).error || msg; } catch {} ko(new Error(msg)); };
  x.onerror = () => ko(new Error('connexion coupée')); x.send(file); }); }
async function uploadFiles(t, list) {
  const files = [...(list || [])].filter((f) => f && f.size); if (!files.length || uploading) return;
  let ok = 0;
  for (let i = 0; i < files.length; i++) { const f = files[i]; uploading = { name: f.name, done: 0, total: f.size, index: i + 1, count: files.length }; paintUpload();
    try { await uploadOne(t, f, (done, total) => { uploading.done = done; uploading.total = total; paintUpload(); }); ok++; } catch (e) { toast(`Échec pour ${f.name} : ${e.message}`); } }
  uploading = null; paintUpload(); if (ok) toast(ok > 1 ? `${ok} fichiers ajoutés` : 'Fichier ajouté'); await load();
}
function paintUpload() { for (const el of document.querySelectorAll('.upbar')) { el.hidden = !uploading; if (!uploading) continue;
  const p = uploading.total ? Math.round((uploading.done / uploading.total) * 100) : 0;
  el.replaceChildren(h('span', {}, `Envoi ${uploading.count > 1 ? `${uploading.index}/${uploading.count} · ` : ''}${uploading.name} · ${p} %`), h('div', { class: 'qb' }, h('i', { style: `width:${p}%` }))); } }
function pickFiles(t) { const input = h('input', { type: 'file', multiple: true, style: 'display:none' }); document.body.append(input);
  input.addEventListener('change', () => { uploadFiles(t, input.files); input.remove(); }); input.click(); }
const CLIP = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20 11.5l-8.2 8.2a5 5 0 01-7-7L13.5 4a3.3 3.3 0 014.7 4.7L9.8 17a1.7 1.7 0 01-2.4-2.4l7.6-7.6"/></svg>';
// Bouton trombone à côté d'une zone de réponse.
function attachBtn(t) { return h('button', { class: 'ghost clip', type: 'button', title: 'Joindre des fichiers (photo, vidéo, PDF…)', onclick: () => pickFiles(t) }, svgEl(CLIP)); }
// Section « Fichiers » du panneau d'une tâche.
function filesBox(t) {
  const files = t.files || [], lastRun = (t.runs || []).filter((r) => r.kind === 'agent').slice(-1)[0];
  const isNew = (f) => !lastRun || f.at > (lastRun.ended || lastRun.started);
  const box = h('div', { class: 'filesbox' }, h('div', { class: 'dlabel' }, `Fichiers${files.length ? ` (${files.length})` : ''}`),
    files.map((f) => h('div', { class: 'frow' }, /\.(png|jpe?g|gif|webp)$/i.test(f.name) ? h('img', { src: fileUrl(t, f.name), alt: '', loading: 'lazy' }) : h('span', { class: 'fico' }, (f.name.split('.').pop() || '?').slice(0, 4).toUpperCase()),
      h('a', { href: fileUrl(t, f.name), target: '_blank', rel: 'noopener' }, f.name), h('span', { class: 'src' }, sizeFr(f.size) + (lastRun && isNew(f) ? ' · pas encore transmis' : '')),
      ANNOTABLE.test(f.name) ? h('button', { class: 'linkbtn', title: 'Entourer, écrire au stylet, puis renvoyer à l’agent', onclick: () => annotate(t, f) }, 'Annoter') : null,
      h('button', { class: 'linkbtn', title: 'Retirer ce fichier', onclick: async () => { await api(fileUrl(t, f.name), { method: 'DELETE' }); toast('Fichier retiré'); load(); } }, 'Retirer'))),
    h('div', { class: 'upbar', hidden: true }),
    h('button', { class: 'dropzone', type: 'button', onclick: () => pickFiles(t) }, svgEl(CLIP), h('span', {}, 'Ajouter des fichiers', h('small', {}, 'photo, vidéo, PDF… ou dépose-les ici ; l’agent les reçoit au prochain lancement ou à ta prochaine réponse'))));
  setTimeout(paintUpload, 0); return box;
}
// Dépôt et collage dans le panneau ouvert.
function initFiles() {
  const d = $('#drawer'), cur = () => openId && byId(openId);
  d.addEventListener('dragover', (e) => { if (cur() && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); d.classList.add('dropping'); } });
  d.addEventListener('dragleave', (e) => { if (!d.contains(e.relatedTarget)) d.classList.remove('dropping'); });
  d.addEventListener('drop', (e) => { d.classList.remove('dropping'); if (!cur() || !e.dataTransfer.files.length) return; e.preventDefault(); uploadFiles(cur(), e.dataTransfer.files); });
  d.addEventListener('paste', (e) => { const files = [...((e.clipboardData || {}).files || [])]; if (cur() && files.length) { e.preventDefault(); uploadFiles(cur(), files); } });
}


// ---------- annotation au stylet ----------
// Sur une capture (ou une image d'une vidéo mise en pause) : entourer, barrer, écrire à la main, puis enregistrer une image
// « annot-… » rangée avec la tâche. « Enregistrer et renvoyer » la transmet à l'agent avec ton commentaire (même conversation).
// Stylet (Apple Pencil) : la pression règle l'épaisseur ; dès qu'un stylet a servi, le doigt et la paume ne dessinent plus.
const ANNOTABLE = /\.(png|jpe?g|gif|webp|mp4|mov|webm)$/i;
const INK = [['Rouge', '#E5322D'], ['Jaune', '#FFC21A'], ['Vert', '#1FA45B'], ['Blanc', '#FFFFFF']];
let penSeen = false;
function annotate(t, f) {
  const isVideo = /\.(mp4|mov|webm)$/i.test(f.name), url = fileUrl(t, f.name);
  const strokes = []; let color = INK[0][1], thick = 1, W = 0, H = 0, frameAt = null, cur = null;
  const base = h('canvas', { class: 'annot-base' }), ink = h('canvas', { class: 'annot-ink' }), stage = h('div', { class: 'annot-stage' });
  const ctx = ink.getContext('2d'), bctx = base.getContext('2d');
  const note = h('textarea', { rows: '2', placeholder: 'Commentaire (facultatif) : ce que tu attends pour la prochaine itération' });
  const lastRun = (t.runs || []).filter((r) => r.kind === 'agent').slice(-1)[0];
  const swatches = INK.map(([n, c]) => h('button', { class: 'sw' + (c === color ? ' on' : ''), title: n, style: `background:${c}`, onclick: (e) => { color = c; for (const b of bar.querySelectorAll('.sw')) b.classList.toggle('on', b === e.currentTarget); } }));
  const thickBtn = h('button', { class: 'pill outline sm', onclick: () => { thick = thick === 1 ? 2.4 : 1; thickBtn.textContent = thick === 1 ? 'Trait fin' : 'Trait épais'; } }, 'Trait fin');
  const undo = h('button', { class: 'pill outline sm', onclick: () => { strokes.pop(); redraw(); } }, 'Annuler le trait');
  const clear = h('button', { class: 'pill outline sm', onclick: () => { strokes.length = 0; redraw(); } }, 'Tout effacer');
  const close = () => { ov.remove(); document.body.classList.remove('annot-open'); removeEventListener('resize', fit); };
  const bar = h('div', { class: 'annot-bar' }, h('button', { class: 'ghost', title: 'Fermer sans enregistrer', onclick: () => { if (!strokes.length || confirmClose()) close(); } }, svgEl(ICON.close)),
    h('div', { class: 'annot-tools' }, swatches, thickBtn, undo, clear));
  const confirmClose = () => { const b = bar.querySelector('.ghost'); if (b.dataset.sure) return true; b.dataset.sure = '1'; toast('Touche encore la croix pour abandonner tes annotations'); setTimeout(() => delete b.dataset.sure, 3000); return false; };
  // Avec un agent qui attend une suite : « Ajouter à ma réponse » met l'image annotée et ton commentaire dans la réponse
  // en préparation (on peut en annoter plusieurs), « Envoyer maintenant » envoie tout ce qui attend d'un coup.
  const canFollow = !!(lastRun && lastRun.canFollow), pendingN = canFollow ? (t.files || []).filter((x) => x.at > (lastRun.ended || lastRun.started) && /^annot-/.test(x.name)).length : 0;
  const saveBtn = h('button', { class: 'pill outline', onclick: () => save(false) }, canFollow ? (pendingN ? `Ajouter à ma réponse (${pendingN + 1})` : 'Ajouter à ma réponse') : 'Enregistrer');
  const sendBtn = canFollow ? h('button', { class: 'pill primary', onclick: () => save(true) }, pendingN ? `Envoyer les ${pendingN + 1} maintenant` : 'Envoyer maintenant') : null;
  const foot = h('div', { class: 'annot-foot' }, note, h('div', { class: 'annot-btns' }, saveBtn, sendBtn));
  const ov = h('div', { class: 'annot' }, bar, stage, foot);
  document.body.append(ov); document.body.classList.add('annot-open');

  // Ajuste l'affichage à l'écran ; les deux toiles gardent la taille réelle de l'image (export net).
  function fit() { if (!W) return; const r = stage.getBoundingClientRect(), k = Math.min((r.width - 8) / W, (r.height - 8) / H, 4);
    for (const c of [base, ink]) { c.style.width = W * k + 'px'; c.style.height = H * k + 'px'; } }
  function setSize(w, h0) { const k = Math.min(1, 4096 / Math.max(w, h0)); W = Math.round(w * k); H = Math.round(h0 * k); for (const c of [base, ink]) { c.width = W; c.height = H; } fit(); }
  function startDrawing(src) { bctx.drawImage(src, 0, 0, W, H); stage.replaceChildren(h('div', { class: 'annot-sheet' }, base, ink)); fit(); }
  addEventListener('resize', fit);

  if (isVideo) { // choisir l'image : lecture, pause au bon moment, puis « Annoter cette image »
    const v = h('video', { src: url, controls: true, playsinline: true, preload: 'metadata', class: 'annot-video' });
    const pick = h('button', { class: 'pill primary', onclick: () => { if (!v.videoWidth) return toast('La vidéo n’est pas encore chargée');
      v.pause(); frameAt = v.currentTime; setSize(v.videoWidth, v.videoHeight); startDrawing(v); pick.remove(); bar.querySelector('.annot-tools').hidden = false; } }, 'Annoter cette image');
    bar.querySelector('.annot-tools').hidden = true; stage.append(h('div', { class: 'annot-pick' }, v, h('div', { class: 'src' }, 'Mets la vidéo en pause sur le moment qui pose problème.'), pick));
  } else { const img = new Image(); img.onload = () => { setSize(img.naturalWidth, img.naturalHeight); startDrawing(img); }; img.onerror = () => toast('Image illisible'); img.src = url; }

  // ---- dessin ----
  const unit = () => Math.max(W, H) / 260;
  const P = (e) => { const r = ink.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height, p: e.pointerType === 'pen' ? Math.max(0.15, e.pressure || 0.5) : 0.5 }; };
  function seg(s, a, b) { ctx.strokeStyle = s.color; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = s.w * (0.35 + b.p * 1.3); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  function drawStroke(s) { const p = s.pts; if (p.length === 1) { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(p[0].x, p[0].y, s.w * 0.8, 0, 7); ctx.fill(); return; } for (let i = 1; i < p.length; i++) seg(s, p[i - 1], p[i]); }
  function redraw() { ctx.clearRect(0, 0, W, H); strokes.forEach(drawStroke); }
  ink.addEventListener('pointerdown', (e) => { if (!W) return;
    if (e.pointerType === 'pen') penSeen = true; else if (e.pointerType === 'touch' && penSeen) return; // paume posée sur l'écran
    e.preventDefault(); try { ink.setPointerCapture(e.pointerId); } catch {} cur = { id: e.pointerId, color, w: unit() * thick, pts: [P(e)] }; strokes.push(cur); drawStroke(cur); });
  ink.addEventListener('pointermove', (e) => { if (!cur || e.pointerId !== cur.id) return; e.preventDefault();
    const co = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const ev of co.length ? co : [e]) { const q = P(ev), last = cur.pts[cur.pts.length - 1]; if (Math.hypot(q.x - last.x, q.y - last.y) < 0.6) continue; cur.pts.push(q); seg(cur, last, q); } });
  const end = (e) => { if (cur && e.pointerId === cur.id) cur = null; };
  ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);

  // ---- enregistrement ----
  async function save(send) { if (!W) return toast('Choisis d’abord l’image à annoter');
    if (!strokes.length && !note.value.trim()) return toast('Rien à enregistrer : entoure ou écris quelque chose');
    for (const b of [saveBtn, sendBtn]) if (b) { b.disabled = true; } (send ? sendBtn : saveBtn).classList.add('busy');
    try {
      const out = h('canvas'); out.width = W; out.height = H; const o = out.getContext('2d'); o.drawImage(base, 0, 0); o.drawImage(ink, 0, 0);
      const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
      const stem = f.name.replace(/\.[^.]+$/, '').replace(/^annot-/, '');
      const hhmm = new Date().toTimeString().slice(0, 5).replace(':', 'h'), taken = new Set((t.files || []).map((x) => x.name));
      let name = `annot-${stem}${frameAt != null ? `-${frameAt.toFixed(1).replace('.', '-')}s` : ''}-${hhmm}.png`; // nom unique : le message à l'agent cite ce nom exact
      for (let n = 2; taken.has(name); n++) name = name.replace(/(-\d+)?\.png$/, '') + `-${n}.png`;
      await uploadOne(t, new File([blob], name, { type: 'image/png' }), () => {});
      const said = note.value.trim(), where = frameAt != null ? ` (à ${frameAt.toFixed(1)} s de ${f.name})` : '';
      // Un fichier que tu venais de joindre (pas encore envoyé) est remplacé par sa version annotée : pas de doublon.
      const pendingOriginal = canFollow && f.at > (lastRun.ended || lastRun.started) && !/^annot-/.test(f.name) && !/^preuve-/.test(f.name);
      if (pendingOriginal) await api(fileUrl(t, f.name), { method: 'DELETE' }).catch(() => {});
      if (canFollow) {
        const HEAD = 'Mes annotations (entouré ou barré = ce qui ne va pas, l’écrit à la main = mes consignes) :';
        let d = drafts.get(lastRun.id) || ''; if (!d.includes(HEAD)) d = (d.trim() ? d.trim() + '\n\n' : '') + HEAD;
        d += `\n- « ${name} »${where}${said ? ' : ' + said : ''}`; drafts.set(lastRun.id, d);
        if (send) { await api(`/api/runs/${lastRun.id}/followup`, { method: 'POST', body: { text: d + '\nCorrige chaque point, puis refais une capture des mêmes écrans.' } }); drafts.delete(lastRun.id); toast('Annotations envoyées à l’agent'); }
        else toast('Ajoutée à ta réponse : annote d’autres fichiers ou appuie sur « Répondre »');
      } else { if (said) await api(`/api/tasks/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: { note: `Annotation ${name} : ${said}` } }).catch(() => {}); toast('Annotation enregistrée'); }
      close(); await load();
    } catch (e) { toast('Échec : ' + e.message); for (const b of [saveBtn, sendBtn]) if (b) { b.disabled = false; b.classList.remove('busy'); } }
  }
}


// ---------- chantiers (data/projects.json) : objectif de code dans un ou plusieurs dépôts, sur sa branche et sa copie de travail ----------
// Données : data.projects (projects.view() côté serveur, avec l'état git de chaque worktree). Création et push :
// routes /api/projects (le serveur passe par tools/project.js). Les tâches s'y rattachent par mots-clés, par le tri rapide,
// par l'agent lui-même, ou ici à la main (champ « Projet » du panneau d'une tâche).
let projFormOpen = false; let repoList = null;
const PSTATUS = [['active', 'Actif'], ['paused', 'En pause'], ['done', 'Terminé']];
function projectField(t) {
  const list = (data.projects || []).filter((p) => p.status === 'active' || p.id === t.project);
  const sel = h('select', { onchange: (e) => patch(t, { project: e.target.value || null }) }, h('option', { value: '' }, 'Aucun'),
    list.map((p) => h('option', { value: p.id, selected: p.id === t.project || null }, p.name)));
  return h('label', { title: t.projectWhy ? 'Rattachée : ' + t.projectWhy : '' }, h('div', { class: 'dlabel' }, 'Chantier'), sel);
}
// Nouveau chantier : un ou plusieurs dépôts du Mac (recensés par le serveur), ou un nouveau dépôt.
function projForm() {
  const name = h('input', { placeholder: 'Nom du chantier (ex. Upload itération 3, Vue projets du dashboard)' }), desc = h('textarea', { rows: '2', placeholder: 'L’objectif en une ou deux phrases : sert à rattacher les tâches et à briefer les agents' });
  const kw = h('input', { placeholder: 'Mots-clés séparés par des virgules (ticket MA-…, écran, feature)' }), branch = h('input', { placeholder: 'Branche (par défaut feature/<chantier>)' });
  const newRepo = h('input', { placeholder: 'Nom du nouveau dépôt (créé dans ~/Documents)' }), direct = h('input', { type: 'checkbox' });
  const box = h('div', { class: 'repos' }, h('span', { class: 'src' }, 'Recherche des dépôts…')), hint = h('div', { class: 'hint' });
  const mode = h('select', {}, h('option', { value: 'existing' }, 'Dans un ou plusieurs dépôts existants'), h('option', { value: 'new' }, 'Dans un nouveau dépôt'));
  const directRow = h('label', { class: 'chk' }, direct, h('span', {}, 'Travailler directement dans le dépôt, sans copie à part (pour un outil qui tourne en direct, comme le dashboard). Sinon : une branche et une copie de travail à part.'));
  const checked = () => [...box.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value);
  const refresh = () => { const isNew = mode.value === 'new', sel = checked(), names = sel.map((p) => p.split('/').pop());
    box.hidden = isNew; newRepo.hidden = !isNew; branch.hidden = isNew || direct.checked; directRow.hidden = isNew || sel.length !== 1; if (sel.length !== 1) direct.checked = false;
    hint.className = 'hint'; hint.textContent = isNew ? 'Un dépôt git local (README, premier commit). Au premier push, un dépôt GitHub privé est créé.'
      : sel.length ? (direct.checked ? `Travail direct dans ${names[0]} : pas de branche à part.` : `Une copie de travail par dépôt, sur la branche ${branch.value || 'feature/<chantier>'}.`) : 'Choisis au moins un dépôt.'; };
  const paint = (list) => { box.replaceChildren(); let g = null;
    for (const r of list) { if (r.group !== g) { g = r.group; box.append(h('div', { class: 'grp' }, g)); }
      const c = h('input', { type: 'checkbox', value: r.path }); c.addEventListener('change', refresh);
      box.append(h('label', { title: r.path }, c, h('span', {}, r.name, ' ', h('small', {}, r.remote ? '' : '· pas de GitHub')))); }
    refresh(); };
  if (repoList) paint(repoList); else api('/api/repos').then((l) => { repoList = l; paint(l); }).catch((e) => box.replaceChildren(h('span', { class: 'src' }, 'Liste des dépôts indisponible : ' + e.message)));
  mode.addEventListener('change', refresh); direct.addEventListener('change', refresh); branch.addEventListener('input', refresh);
  const go = h('button', { class: 'pill primary', onclick: () => busy(go, async () => { if (!name.value.trim()) { name.focus(); throw new Error('nom manquant'); }
    const isNew = mode.value === 'new', sel = checked();
    if (isNew && !newRepo.value.trim()) newRepo.value = name.value.trim();
    if (!isNew && !sel.length) throw new Error('choisis au moins un dépôt');
    const p = await api('/api/projects', { method: 'POST', body: { name: name.value.trim(), description: desc.value.trim(), keywords: kw.value.split(',').map((x) => x.trim()).filter(Boolean),
      repos: isNew ? [] : sel, newRepo: isNew ? newRepo.value.trim() : undefined, direct: !isNew && direct.checked, branch: branch.value.trim() || undefined } });
    projFormOpen = false; repoList = null; toast(`Chantier créé : ${p.repos.map((r) => r.repo).join(' + ')}`); await load(); }) }, 'Créer le chantier');
  setTimeout(refresh, 0);
  return h('div', { class: 'card pform' }, name, desc, kw, mode, box, newRepo, directRow, branch, hint,
    h('div', {}, go, h('span', { class: 'src', style: 'margin-left:10px' }, 'Création des copies de travail : jusqu’à une minute.')));
}
function projCard(p) {
  const tasks = (data.tasks || []).filter((t) => t.project === p.id), open = tasks.filter((t) => t.status !== 'done');
  const st = h('select', { onchange: async (e) => { await api(`/api/projects/${p.id}`, { method: 'PATCH', body: { status: e.target.value } }); toast('Chantier mis à jour'); load(); } }, PSTATUS.map(([v, l]) => h('option', { value: v, selected: p.status === v || null }, l)));
  const wts = (p.git || []).map((g) => [h('b', {}, g.repo),
    h('code', { title: 'Copier le chemin', style: 'cursor:copy', onclick: () => { navigator.clipboard && navigator.clipboard.writeText(g.path); toast('Chemin copié'); } }, g.path.replace(/^\/Users\/[^/]+/, '~')),
    g.missing ? h('span', { class: 'warn' }, 'copie absente') : h('span', { class: g.changed ? 'warn' : 'src' },
      g.direct ? `direct · ${g.branch || '?'}` : `${g.branch || '?'} · ${g.commits} commit${g.commits > 1 ? 's' : ''} depuis ${g.base}`,
      g.changed ? ` · ${g.changed} fichier${g.changed > 1 ? 's' : ''} non commité${g.changed > 1 ? 's' : ''}` : '', g.ahead ? ` · ${g.ahead} à pousser` : '',
      h('div', { class: 'gh' }, g.remote ? `GitHub : ${g.remote}` : 'Pas encore sur GitHub (dépôt privé créé au premier push)'))]);
  const noGh = (p.git || []).some((g) => !g.remote);
  const push = h('button', { class: 'pill outline sm', onclick: () => busy(push, async () => {
    if (!push.dataset.sure) { push.dataset.sure = '1'; push.textContent = noGh ? 'Confirmer : créer le dépôt GitHub privé et pousser' : 'Confirmer le push'; setTimeout(() => { if (push.isConnected) { delete push.dataset.sure; push.textContent = noGh ? 'Pousser (crée le dépôt GitHub privé)' : 'Pousser sur GitHub'; } }, 5000); return; }
    const r = await api(`/api/projects/${p.id}/push`, { method: 'POST' }); toast(r.map((x) => `${x.repo} : ${x.createdRemote ? 'dépôt privé créé, ' : ''}${x.pushed} poussée`).join(' · ')); await load(); }) }, noGh ? 'Pousser (crée le dépôt GitHub privé)' : 'Pousser sur GitHub');
  const add = h('input', { placeholder: 'Nouvelle tâche dans ce chantier…' });
  const addGo = async () => { const title = add.value.trim(); if (!title) return add.focus(); await api('/api/tasks', { method: 'POST', body: { title, scope: DEF_SCOPE, project: p.id, projectWhy: 'créée dans le chantier' } }); add.value = ''; toast('Tâche ajoutée au chantier'); load(); };
  add.addEventListener('keydown', (e) => { if (e.key === 'Enter') addGo(); });
  return h('div', { class: 'card proj' },
    h('div', { class: 'cardh' }, h('div', {}, h('h2', {}, p.name), h('div', { class: 'src' }, `${(p.repos || []).map((r) => r.repo).join(' + ')} · créé le ${new Date(p.created).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`)), h('div', { style: 'display:flex;gap:8px;align-items:center' }, p.status === 'active' ? push : null, st)),
    p.description ? h('p', { style: 'margin:8px 0 0' }, p.description) : null,
    (p.keywords || []).length ? h('div', { class: 'kw' }, p.keywords.map((k) => h('span', {}, k))) : null,
    h('div', { style: 'margin-top:10px' }, wts.map((row) => h('div', { class: 'wt' }, row))),
    h('div', { class: 'projtasks' }, h('div', { class: 'dlabel' }, `Tâches (${open.length} ouverte${open.length > 1 ? 's' : ''}${tasks.length > open.length ? `, ${tasks.length - open.length} terminée${tasks.length - open.length > 1 ? 's' : ''}` : ''})`),
      open.map((t) => h('button', { class: 'tasklink', onclick: () => drawer(t) }, t.title, t.projectWhy && !['à la main', 'créée dans le chantier', 'créée dans le projet'].includes(t.projectWhy) ? h('span', { class: 'src' }, ` · ${t.projectWhy}`) : null))),
    p.status === 'active' ? h('div', { class: 'projadd' }, add, h('button', { class: 'pill outline sm', onclick: addGo }, 'Ajouter')) : null);
}
function renderProjects() {
  const list = $('#projList'), form = $('#projForm'); if (!list) return;
  if (projFormOpen) { if (!form.firstChild) form.append(projForm()); } else form.replaceChildren();
  const ps = [...(data.projects || [])].sort((a, b) => PSTATUS.findIndex((x) => x[0] === a.status) - PSTATUS.findIndex((x) => x[0] === b.status) || b.created.localeCompare(a.created));
  list.replaceChildren(...(ps.length ? ps.map(projCard) : [h('div', { class: 'card empty' }, 'Aucun chantier. « Nouveau chantier » part d’un ou plusieurs dépôts du Mac (une branche et une copie de travail chacun), ou crée un nouveau dépôt.')]));
}


// ---------- fichiers montrés dans la conversation ----------
// Vignettes à la place des noms : ce que tu as envoyé (sous ta question), ce que l'agent a déposé pendant un échange
// (ses captures « preuve-… », sous sa réponse). Un appui ouvre en grand, avec « Annoter » sans quitter la conversation.
const IMG = /\.(png|jpe?g|gif|webp)$/i, VID = /\.(mp4|mov|webm|m4v)$/i;
// Fichiers apparus dans la tâche pendant un échange (entre son début et sa fin), sauf ceux que tu lui avais envoyés.
function producedBy(t, r) { if (!r || !r.started) return [];
  const a = Date.parse(r.started), b = r.ended ? Date.parse(r.ended) + 5000 : Date.now(), sent = new Set(r.attached || []);
  return (t.files || []).filter((f) => { const at = Date.parse(f.at); return at >= a && at <= b && !sent.has(f.name) && !/^annot-/.test(f.name); }).map((f) => f.name); }
function mediaStrip(t, names, cls = '', caption) {
  const files = (names || []).map((n) => (t.files || []).find((f) => f.name === n) || { name: n, gone: true }); if (!files.length) return null;
  const media = files.filter((f) => !f.gone && (IMG.test(f.name) || VID.test(f.name)));
  const cap = caption || (cls === 'mine' ? (files.length > 1 ? 'Tes fichiers' : 'Ton fichier') : files.length > 1 ? 'Captures de l’agent' : 'Capture de l’agent');
  return h('div', { class: 'media ' + cls }, h('div', { class: 'cap' }, cap),
    files.map((f) => f.gone ? h('span', { class: 'doc', title: 'Fichier retiré de la tâche' }, f.name)
      : IMG.test(f.name) ? h('button', { class: 'th', title: f.name, onclick: () => lightbox(t, media, f) }, h('img', { src: fileUrl(t, f.name), alt: f.name, loading: 'lazy' }))
      : VID.test(f.name) ? h('button', { class: 'th', title: f.name, onclick: () => lightbox(t, media, f) }, h('video', { src: fileUrl(t, f.name) + '#t=0.1', preload: 'metadata', muted: true, playsinline: true }), h('span', { class: 'play' }, svgEl(ICON.play)), h('span', { class: 'vtag' }, 'VIDÉO'))
      : h('a', { class: 'doc', href: fileUrl(t, f.name), target: '_blank', rel: 'noopener' }, f.name)));
}
function lightbox(t, list, start) {
  let i = Math.max(0, list.findIndex((f) => f.name === start.name));
  const title = h('b'), body = h('div', { class: 'lbb' });
  const close = () => { ov.remove(); document.body.classList.remove('annot-open'); removeEventListener('keydown', key, true); };
  const show = () => { const f = list[i]; title.textContent = `${f.name}${list.length > 1 ? `  ·  ${i + 1}/${list.length}` : ''}`;
    body.replaceChildren(VID.test(f.name) ? h('video', { src: fileUrl(t, f.name), controls: true, autoplay: true, playsinline: true }) : h('img', { src: fileUrl(t, f.name), alt: f.name })); };
  const go = (d) => { i = (i + d + list.length) % list.length; show(); };
  const key = (e) => { if (['Escape', 'ArrowRight', 'ArrowLeft'].includes(e.key)) e.stopImmediatePropagation(); if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  const ov = h('div', { class: 'lightbox' },
    h('div', { class: 'lbh' }, title, h('button', { class: 'pill outline sm', onclick: () => { const f = list[i]; close(); annotate(t, f); } }, 'Annoter'),
      h('a', { class: 'pill outline sm', href: fileUrl(t, list[i].name), target: '_blank', rel: 'noopener', onclick: (e) => { e.currentTarget.href = fileUrl(t, list[i].name); } }, 'Ouvrir'),
      h('button', { class: 'ghost', title: 'Fermer', onclick: close }, svgEl(ICON.close))),
    body, list.length > 1 ? h('div', { class: 'lbn' }, h('button', { class: 'pill outline sm', style: 'color:#fff;border-color:#4a504b;background:transparent', onclick: () => go(-1) }, '‹ Précédent'), h('button', { class: 'pill outline sm', style: 'color:#fff;border-color:#4a504b;background:transparent', onclick: () => go(1) }, 'Suivant ›')) : null);
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target === body) close(); });
  // balayage horizontal sur téléphone ou tablette
  let x0 = null; body.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  body.addEventListener('touchend', (e) => { if (x0 == null || list.length < 2) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
  addEventListener('keydown', key, true); document.body.append(ov); document.body.classList.add('annot-open'); show();
}


// ---------- apprentissages : la mémoire apprise de tes corrections (memoire.js), validée à la main ----------
let learn = null, learnPoll = null; const learnOpen = new Set();
const MEMNAME = (k) => ({ profil: 'Profil', ton: 'Ton des messages', tri: 'Règles de tri' })[k] || 'Fiche · ' + k.replace(/^playbook:/, '');
async function loadLearn() { try { learn = await api('/api/memoire'); } catch { return; } renderLearn(); if (typeof renderSubtabs === 'function') renderSubtabs();
  clearTimeout(learnPoll); if (learn.reflecting) learnPoll = setTimeout(loadLearn, 5000); }
// Différence ligne à ligne (fichiers courts) : lignes retirées, ajoutées, et une ligne inchangée autour.
function lineDiff(a, b) { const A = a ? a.split('\n') : [], B = b ? b.split('\n') : [], n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; while (i < n && j < m) { if (A[i] === B[j]) { out.push(['same', A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(['del', A[i++]]); else out.push(['add', B[j++]]); }
  while (i < n) out.push(['del', A[i++]]); while (j < m) out.push(['add', B[j++]]);
  const keep = out.map((x, k) => x[0] !== 'same' || out.slice(Math.max(0, k - 1), k + 2).some((y) => y[0] !== 'same'));
  const box = h('div', { class: 'diff' }); let skipped = 0; const gap = () => { if (skipped) box.append(h('div', { class: 'gap' }, `… ${skipped} ligne${skipped > 1 ? 's' : ''} inchangée${skipped > 1 ? 's' : ''}`)); skipped = 0; };
  out.forEach((x, k) => { if (!keep[k]) { skipped++; return; } gap(); box.append(h('div', { class: x[0], title: x[0] === 'add' ? 'Ajouté' : x[0] === 'del' ? 'Retiré' : '' }, x[1] || ' ')); }); gap();
  return box; }
function propCard(p) {
  const why = h('input', { placeholder: 'Pourquoi tu refuses (facultatif, il en tiendra compte)' });
  const acc = h('button', { class: 'pill primary sm', onclick: () => busy(acc, async () => { await api(`/api/memoire/proposals/${p.id}`, { method: 'POST', body: { decision: 'accept' } }); toast('Appris'); await loadLearn(); }) }, 'Accepter');
  const ref = h('button', { class: 'pill outline sm', onclick: () => busy(ref, async () => { await api(`/api/memoire/proposals/${p.id}`, { method: 'POST', body: { decision: 'refuse', comment: why.value.trim() } }); toast('Refusé'); await loadLearn(); }) }, 'Refuser');
  return h('div', { class: 'card prop' }, h('div', { class: 'cardh' }, h('div', {}, h('h2', {}, p.title), h('div', { class: 'file' }, `${MEMNAME(p.file)} · ${p.content.length} caractères${p.before ? '' : ' · nouvelle fiche'}${p.content ? '' : ' · retrait de la fiche'}`))),
    h('p', { style: 'margin:8px 0 0' }, p.why), lineDiff(p.before.trim(), p.content.trim()), h('div', { class: 'row' }, acc, ref, why));
}
function renderLearn() {
  const box = $('#learnBody'); if (!box || !learn) return; const L = learn, m = L.metrics;
  const rb = $('#learnReflect'); if (rb && !rb.classList.contains('busy')) { rb.disabled = L.reflecting || !L.pendingSignals || null; rb.textContent = L.reflecting ? 'Réflexion en cours…' : L.pendingSignals ? `Réfléchir maintenant (${L.pendingSignals} correction${L.pendingSignals > 1 ? 's' : ''})` : 'Rien de nouveau à apprendre'; }
  const tile = (v, label, sub) => h('div', { class: 'metric' }, h('span', {}, label), h('b', {}, v), sub ? h('span', {}, sub) : null);
  const metrics = h('div', { class: 'lmetrics' },
    tile(m.sentUnchanged == null ? '—' : m.sentUnchanged + ' %', 'Messages envoyés sans retouche', m.sentTotal ? `sur ${m.sentTotal} en 7 jours` : 'pas encore d’envoi mesuré'),
    tile(m.followupsPerTask == null ? '—' : String(m.followupsPerTask).replace('.', ','), 'Corrections par tâche', m.agents ? `${m.agents} lancement${m.agents > 1 ? 's' : ''} en 7 jours` : ''),
    tile(String(m.manualTasks), 'Tâches tapées à la main', '7 jours'),
    tile(m.avgCost == null ? '—' : m.avgCost.toFixed(2).replace('.', ',') + ' $', 'Coût moyen d’un agent', '7 jours, prix catalogue'),
    tile(`${Math.round(m.memory.always / 4)} tokens`, 'Mémoire lue par chaque agent', `plafond ${Math.round(m.memory.alwaysLimit / 4)} · ${m.memory.playbooks}/${m.memory.playbooksLimit} fiches`));
  const props = L.proposals.length ? L.proposals.map(propCard) : [h('div', { class: 'card empty' }, L.reflecting ? 'Réflexion en cours…' : L.pendingSignals ? `${L.pendingSignals} correction${L.pendingSignals > 1 ? 's' : ''} notée${L.pendingSignals > 1 ? 's' : ''} depuis la dernière réflexion. Elle tourne ce soir à 19 h, ou maintenant avec le bouton.` : 'Aucune proposition en attente. Les corrections se notent toutes seules au fil de la journée.')];
  const memCard = h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'cardh' }, h('h2', {}, 'Mémoire actuelle')),
    L.files.map((f) => { const pct = Math.min(100, Math.round(100 * f.size / f.limit)), open = learnOpen.has(f.key);
      return h('div', { class: 'memfile' }, h('div', { class: 'mh' }, h('b', {}, MEMNAME(f.key)), h('span', { class: 'src' }, `${f.size} / ${f.limit} car.`), h('div', { class: 'gauge' + (pct > 85 ? ' warn' : '') }, h('i', { style: `width:${pct}%` })),
          L.undoable[f.key] ? h('button', { class: 'linkbtn', title: 'Revenir à la version d’avant la dernière modification acceptée', onclick: (e) => busy(e.currentTarget, async () => { await api('/api/memoire/undo', { method: 'POST', body: { file: f.key } }); toast('Modification annulée'); await loadLearn(); }) }, 'Annuler la dernière modification') : null,
          h('button', { class: 'linkbtn', onclick: () => { open ? learnOpen.delete(f.key) : learnOpen.add(f.key); renderLearn(); } }, open ? 'Masquer' : 'Voir')),
        open ? h('pre', {}, f.content.trim() || '(vide)') : null); }));
  const recent = L.recent.length ? h('div', { class: 'card', style: 'margin-top:16px' }, h('div', { class: 'cardh' }, h('h2', {}, 'Dernières décisions')),
    h('ul', { class: 'notes' }, L.recent.map((p) => h('li', {}, h('time', {}, new Date(p.decidedAt || p.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })),
      `${({ accepted: 'Accepté', refused: 'Refusé', rejected: 'Écarté (hors plafond)', superseded: 'Remplacé' })[p.status] || p.status} : ${p.title}${p.reason ? ' · ' + p.reason : ''}${p.comment ? ' · « ' + p.comment + ' »' : ''}`)))) : '';
  const last = L.lastReflect ? h('p', { class: 'src', style: 'margin:0 0 12px' }, `Dernière réflexion : ${new Date(L.lastReflect).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${L.lastNotes ? ' · ' + L.lastNotes : ''}`) : '';
  box.replaceChildren(metrics, last, ...props, memCard, recent);
}


// ---------- zones de texte qui grandissent ----------
function autoGrow(ta) { const max = Math.round(window.innerHeight * (ta.classList.contains('big') ? 0.75 : 0.6)); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, max) + 'px'; }

// ---------- barre « Demande » ----------
// Une seule barre, transparente : tu tapes, le serveur aiguille (intent.js) et fait. La page n'affiche qu'une ligne de
// résultat (« Salon allumé », « Rappel vendredi 9 h »…), avec « pas ça ? » pour choisir un autre type et « Annuler »
// quand c'est réversible. Les résultats immédiats s'effacent seuls ; une question reste jusqu'à ce que tu la fermes
// (fermeture gardée côté serveur) ou 30 minutes après sa réponse.
let asks = [], lastDemande = null, dmTimer = null;
const MODE_FR = { ask: 'Une question', run: 'Lancer un agent', task: 'Une tâche pour plus tard', message: 'Un message à envoyer', remind: 'Un rappel', watch: 'Une surveillance', home: 'Une commande maison', remember: 'À retenir' };
const INSTANT = new Set(['home', 'remind', 'watch', 'remember', 'update', 'task', 'numbers']);
async function loadAsks() { try { asks = await api('/api/asks'); } catch { return; } renderDemande(); }
// Défait ce que la demande précédente a créé avant de la relancer autrement.
async function undoDemande(ld) {
  if (ld.runId && ld.mode !== 'ask') await api(`/api/runs/${ld.runId}/stop`, { method: 'POST' }).catch(() => {});
  if (ld.mode === 'ask' && ld.runId) { await api(`/api/runs/${ld.runId}/stop`, { method: 'POST' }).catch(() => {}); await api(`/api/asks/${ld.runId}/close`, { method: 'POST' }).catch(() => {}); }
  if (ld.taskId && ['task', 'run', 'message'].includes(ld.mode)) await api(`/api/tasks/${encodeURIComponent(ld.taskId)}/drop`, { method: 'POST', body: { reason: 'mauvais aiguillage de la barre Demande' } }).catch(() => {});
  if (ld.reminderId || ld.watchId || ld.memoryFile || (ld.mode === 'update' && ld.before)) await api('/api/demande/undo', { method: 'POST', body: { reminderId: ld.reminderId, watchId: ld.watchId, memoryFile: ld.applied ? ld.memoryFile : undefined, taskId: ld.taskId, before: ld.before } }).catch(() => {});
}
async function demande(text, mode, replace) {
  try {
    if (replace) await undoDemande(replace);
    lastDemande = { mode: 'pending', said: 'Je m’en occupe…', text, at: Date.now() }; renderDemande();
    const r = await api('/api/ask', { method: 'POST', body: { text, ...(mode ? { mode } : {}) } });
    lastDemande = { ...r, text, at: Date.now() };
    await load(); await loadAsks(); renderDemande();
    if (r.mode === 'run' && r.taskId) { const t = byId(r.taskId); if (t) drawer(t); }
    window.scrollTo(0, 0);
  } catch (e) { lastDemande = { mode: 'error', ok: false, said: 'Échec : ' + e.message, text, at: Date.now() }; renderDemande(); }
}
function renderDemande() {
  const box = $('#demande'); if (!box) return; clearTimeout(dmTimer);
  const cur = asks[0], life = lastDemande && (INSTANT.has(lastDemande.mode) && lastDemande.ok !== false && !lastDemande.choices ? 12000 : 10 * 60000);
  const ld = lastDemande && Date.now() - lastDemande.at < life ? lastDemande : null;
  if (ld && ld.mode !== 'ask') dmTimer = setTimeout(renderDemande, life - (Date.now() - ld.at) + 50);
  if (!cur && !ld) { box.hidden = true; return; }
  box.hidden = false; const parts = [];
  if (ld && ld.mode !== 'ask') {
    const alts = h('div', { class: 'alts', hidden: true }, ...Object.keys(MODE_FR).filter((m) => m !== ld.mode).map((m) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, () => demande(ld.text, m, ld)) }, MODE_FR[m])));
    const t = ld.taskId && byId(ld.taskId);
    parts.push(h('div', { class: 'dmh line' + (ld.ok === false ? ' ko' : '') },
      h('span', { class: 'said' }, ld.said || ''),
      h('div', { class: 'alt' },
        t ? h('button', { class: 'pill outline sm', onclick: () => drawer(t) }, 'Voir') : null,
        (ld.reminderId || ld.watchId || (ld.mode === 'update' && ld.before) || (ld.mode === 'remember' && ld.applied)) ? h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { await undoDemande(ld); lastDemande = null; toast('Annulé'); await load(); renderDemande(); }) }, 'Annuler') : null,
        ld.mode !== 'pending' && ld.mode !== 'error' ? h('button', { class: 'ghost sm', title: ld.why ? 'Compris comme : ' + ld.why : '', onclick: () => { alts.hidden = !alts.hidden; clearTimeout(dmTimer); } }, 'pas ça ?') : null,
        h('button', { class: 'ghost', title: 'Fermer', onclick: () => { lastDemande = null; renderDemande(); } }, svgEl(ICON.close)))));
    // détails propres à certains résultats
    if (ld.choices) parts.push(h('div', { class: 'alt', style: 'margin:8px 0 0' }, ...ld.choices.map((c) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { const r = await api('/api/demande/update', { method: 'POST', body: { taskId: c.id, change: ld.change, text: ld.text } }); lastDemande = { ...ld, ...r, choices: null, at: Date.now() }; await load(); renderDemande(); }) }, c.title))));
    if (ld.others && ld.others.length) parts.push(h('div', { class: 'alt', style: 'margin:8px 0 0' }, h('span', { class: 'src' }, 'Pas la bonne PR ?'), ...ld.others.map((p) => h('button', { class: 'pill outline sm', title: p.title, onclick: (e) => busy(e.currentTarget, () => demande(`préviens-moi quand la PR ${p.number} est mergée`, 'watch', ld)) }, `#${p.number} ${p.title.slice(0, 40)}`))));
    if (ld.metrics && ld.metrics.length) parts.push(h('div', { class: 'nums' }, ...ld.metrics.map((m) => h('div', { class: 'num' + (m.bad ? ' bad' : '') }, h('b', {}, m.value), h('span', {}, m.label), m.delta ? h('i', {}, m.delta) : null))));
    if (ld.files && ld.files.length) { const byTask = new Map(); for (const f of ld.files) (byTask.get(f.taskId) || byTask.set(f.taskId, []).get(f.taskId)).push(f.name);
      for (const [id, names] of byTask) { const t2 = byId(id); if (t2) parts.push(mediaStrip(t2, names, '', t2.title)); } }
    alts.hidden = true; parts.push(alts);
  }
  if (cur) { const t = { id: 'ask', title: 'Question', scope: DEF_SCOPE, runs: cur.runs, files: [] }, last = cur.last;
    const close = async () => { await api(`/api/asks/${cur.root}/close`, { method: 'POST' }).catch(() => {}); if (lastDemande && lastDemande.mode === 'ask') lastDemande = null; await loadAsks(); };
    const alts = h('div', { class: 'alts', hidden: true }, ...Object.keys(MODE_FR).filter((m) => m !== 'ask').map((m) => h('button', { class: 'pill outline sm', onclick: (e) => busy(e.currentTarget, async () => { await close(); await demande(cur.question, m, { mode: 'ask', runId: last.id }); }) }, MODE_FR[m])));
    parts.push(h('div', { class: 'dmh', style: parts.length ? 'margin-top:10px' : '' }, h('b', {}, cur.question || 'Question'),
      h('div', { class: 'alt' }, h('button', { class: 'pill outline sm', disabled: last.running || null, title: 'Créer une tâche avec cette question et la réponse', onclick: (e) => busy(e.currentTarget, async () => { const nt = await api(`/api/asks/${last.id}/task`, { method: 'POST' }); await close(); toast('Tâche créée'); await load(); const x = byId(nt.id); if (x) drawer(x); }) }, 'En faire une tâche'),
        h('button', { class: 'ghost sm', onclick: () => { alts.hidden = !alts.hidden; } }, 'pas ça ?'),
        h('button', { class: 'ghost', title: 'Fermer cette question', onclick: (e) => busy(e.currentTarget, close) }, svgEl(ICON.close)))));
    parts.push(alts);
    parts.push(runEl(t, last.id));
    if (last.running) dmTimer = setTimeout(loadAsks, 4000); }
  box.replaceChildren(...parts);
}

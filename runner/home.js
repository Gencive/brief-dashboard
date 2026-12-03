// Commandes maison de la barre « Demande », sans modèle (système 1) : « allume le salon », « éteins tout »,
// « chauffage à 19 dans la chambre », « clim off », « mets Netflix sur la télé », « volume du salon à 30 ».
// Les noms viennent du dashboard maison (/api/state) ; les ordres passent par ses routes, rien d'autre.
'use strict';
const API = process.env.MAISON_API || 'http://127.0.0.1:8787';
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'");
let plan = null; // mode à blanc (tests) : les ordres sont notés au lieu d'être envoyés
const call = async (method, p, body) => { if (plan && method !== 'GET') { plan.push(`${method} ${p} ${body ? JSON.stringify(body) : ''}`); return {}; } const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || `réponse ${r.status}`); return j; };
// Mots d'une pièce dans la phrase -> appareils de cette pièce (noms du dashboard, accents ignorés).
// Liste générique : à adapter aux noms de pièces de son propre dashboard maison.
const ROOM = [['chambre', /chambre/], ['salle a manger', /salle a manger|\bsam\b/], ['cuisine', /cuisine/], ['salon', /salon/], ['en bas', /en bas|rez/], ['bureau', /bureau/], ['entree', /entree/], ['bibliotheque', /biblio/], ['tv', /gradient|tele|tv/]];
const num = (f) => { const m = /(\d+(?:[.,]\d+)?)\s*(%|pour ?cent|degres?|°)?/.exec(f); return m ? { n: parseFloat(m[1].replace(',', '.')), unit: m[2] || '' } : null; };

async function run(text, opts = {}) { plan = opts.dry ? [] : null; try { const r = await run1(text); return plan ? { ...r, plan } : r; } finally { plan = null; } }
async function run1(text) {
  const f = fold(text), st = await call('GET', '/api/state');
  const off = /\b(eteins|eteint|eteindre|coupe|couper|ferme|off|stop)\b/.test(f), on = !off && /\b(allume|allumer|on|ouvre|lance|mets|met|demarre)\b/.test(f);
  const room = (ROOM.find(([, re]) => re.test(f)) || [])[0];
  const done = [];

  // ---- chauffage (radiateurs) ----
  if (/\b(chauffage|radiateurs?|chauffe)\b/.test(f)) {
    const rads = (st.climate.devices || []).filter((d) => /radiator/i.test(d.type || '')), n = num(f);
    const target = rads.filter((d) => !room || fold(d.name).includes(room));
    if (!target.length) return { ok: false, said: `Je ne trouve pas de radiateur « ${room} ».` };
    const t = off ? 5 : n ? n.n : null; if (t == null) return { ok: false, said: 'Quelle température ? (ex. « chauffage à 19 »)' };
    for (const d of target) await call('POST', `/api/radiator/${d.id}`, { target: t });
    return { ok: true, said: `${target.length > 1 ? 'Radiateurs' : target[0].name} à ${t} °C` };
  }
  // ---- clim ----
  if (/\b(clim|climatisation|climatiseur)\b/.test(f)) {
    const r = (st.climate.remotes || []).find((x) => /air|clim/i.test(`${x.type} ${x.name}`)); if (!r) return { ok: false, said: 'Pas de clim dans le dashboard.' };
    await call('POST', `/api/remote/${r.id}`, { on: !off }); return { ok: true, said: `Clim ${off ? 'éteinte' : 'allumée'}` };
  }
  // ---- télé ----
  if (/\b(tele|tv|television|netflix|youtube|plex|disney|prime video|apple tv|ps5|playstation|hdmi)\b/.test(f) && !/\b(gradient|lumiere|lampe)\b/.test(f)) {
    const tv = st.tv || {}, apps = tv.apps || [], inputs = tv.inputs || [];
    const app = apps.find((a) => f.includes(fold(a.name))) || (/\bdisney/.test(f) && apps.find((a) => /disney/i.test(a.name))) || (/\bprime/.test(f) && apps.find((a) => /prime/i.test(a.name)));
    const input = /ps5|playstation/.test(f) ? inputs.find((i) => /ps5|playstation/i.test(i.name)) : (/hdmi ?(\d)/.exec(f) && inputs.find((i) => i.id === 'HDMI_' + /hdmi ?(\d)/.exec(f)[1]));
    const n = num(f);
    if (off && !app && !/\b(son|volume)\b/.test(f)) { await call('POST', '/api/tv', { action: 'off' }); return { ok: true, said: 'Télé éteinte' }; }
    if (/\b(volume|son)\b/.test(f) && n) { await call('POST', '/api/tv', { action: 'volume', value: Math.round(n.n) }); return { ok: true, said: `Volume de la télé à ${Math.round(n.n)}` }; }
    if (/\b(coupe le son|mute|muet)\b/.test(f)) { await call('POST', '/api/tv', { action: 'mute', value: true }); return { ok: true, said: 'Son de la télé coupé' }; }
    if (/\b(pause)\b/.test(f)) { await call('POST', '/api/tv', { action: 'pause' }); return { ok: true, said: 'Pause' }; }
    if (/\b(reprends|play|lecture)\b/.test(f)) { await call('POST', '/api/tv', { action: 'play' }); return { ok: true, said: 'Lecture' }; }
    if (!tv.online) { await call('POST', '/api/tv', { action: 'on' }); done.push('télé allumée'); if (app || input) if (!plan) await new Promise((r) => setTimeout(r, 6000)); }
    if (input) { await call('POST', '/api/tv', { action: 'input', value: input.id }); return { ok: true, said: [...done, `entrée ${input.name}`].join(', ').replace(/^./, (c) => c.toUpperCase()) }; }
    if (app) { await call('POST', '/api/tv', { action: 'launch', value: app.id }); return { ok: true, said: [...done, `${app.name} lancé`].join(', ').replace(/^./, (c) => c.toUpperCase()) }; }
    // « lance Bluey sur la télé » : on ouvre Plex ; choisir l'épisode se fait sur la télé
    const what = /\b(?:lance|mets|met)\s+(.+?)\s+sur la (?:tele|tv)/.exec(f);
    if (what) { const plex = apps.find((a) => /plex/i.test(a.name)); if (plex) { await call('POST', '/api/tv', { action: 'launch', value: plex.id }); return { ok: true, said: [...done, `Plex ouvert sur la télé : « ${what[1]} » est à choisir dans Plex`].join(', ').replace(/^./, (c) => c.toUpperCase()) }; } }
    if (on && !done.length) { await call('POST', '/api/tv', { action: 'on' }); return { ok: true, said: 'Télé allumée' }; }
    if (done.length) return { ok: true, said: 'Télé allumée' };
    return { ok: false, said: 'Je n’ai pas compris la commande pour la télé.' };
  }
  // ---- enceintes ----
  if (/\b(enceintes?|google home|musique)\b/.test(f)) {
    const sps = (st.speakers || []).filter((s) => !room || fold(s.name).includes(room)), n = num(f);
    if (!sps.length) return { ok: false, said: 'Enceinte introuvable.' };
    for (const s of sps) await call('POST', `/api/speaker/${s.host}`, n ? { level: Math.round(n.n) } : { muted: off });
    return { ok: true, said: `${sps.length > 1 ? 'Enceintes' : sps[0].name} : ${n ? 'volume ' + Math.round(n.n) : off ? 'son coupé' : 'son remis'}` };
  }
  // ---- lumières (Hue) ----
  const groups = st.hue.groups || [], lights = st.hue.lights || [], n = num(f);
  const bri = /\b(tamise|doucement|faible|tamisee?)\b/.test(f) ? 30 : n && /%|pour/.test(n.unit) ? n.n : n && /\ba\b/.test(f) && !off ? n.n : null;
  const cmd = off ? { on: false } : bri != null ? { bri: Math.max(1, Math.round(bri * 2.54)) } : { on: true };
  const all = /\b(tout|toutes|partout|maison)\b/.test(f) && !room;
  if (all) { await call('PUT', '/api/hue/group/0', cmd); return { ok: true, said: `Toutes les lumières ${off ? 'éteintes' : bri != null ? `à ${Math.round(bri)} %` : 'allumées'}` }; }
  // une lampe nommée précisément l'emporte sur la pièce
  const light = lights.filter((l) => { const w = fold(l.name).split(/\s+/).filter((x) => x.length > 3 && !['lampe', 'suspension', 'plafonnier', 'ambiance', 'white', 'candle', 'salon', 'chambre', 'entre', 'entree', 'bureau', 'cuisine', 'salle', 'manger', 'bibliotheque'].includes(x)); return w.length && w.every((x) => f.includes(x)); })
    .sort((a, b) => b.name.length - a.name.length)[0];
  const group = room && groups.find((g) => fold(g.name).includes(room));
  if (light && (!group || fold(light.name).split(/\s+/).length > 1 && !/\b(pieces?|tout le)\b/.test(f))) { await call('PUT', `/api/hue/light/${light.id}`, cmd); return { ok: true, said: `${light.name} ${off ? 'éteinte' : bri != null ? `à ${Math.round(bri)} %` : 'allumée'}` }; }
  if (group) { await call('PUT', `/api/hue/group/${group.id}`, cmd); return { ok: true, said: `${group.name} ${off ? 'éteint' : bri != null ? `à ${Math.round(bri)} %` : 'allumé'}` }; }
  if (room) { const ls = lights.filter((l) => fold(l.name).includes(room.slice(0, 5))); if (ls.length) { for (const l of ls) await call('PUT', `/api/hue/light/${l.id}`, cmd); return { ok: true, said: `${ls.length} lampe${ls.length > 1 ? 's' : ''} « ${room} » ${off ? 'éteinte' : 'allumée'}${ls.length > 1 ? 's' : ''}` }; } }
  return { ok: false, said: `Je n’ai pas trouvé quoi ${off ? 'éteindre' : 'allumer'}. Pièces : ${groups.map((g) => g.name).join(', ')}.` };
}

module.exports = { run };

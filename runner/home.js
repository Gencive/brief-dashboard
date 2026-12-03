// Home commands of the "Request" bar, without a model (system 1): "turn on the living room", "turn everything off",
// "heating to 19 in the bedroom", "air conditioning off", "put Netflix on the TV", "living room volume at 30".
// The commands are parsed in French (the original wording: allume, eteins, chauffage, clim, tele…) and in English
// (turn on/off, lights, heating, volume…).
// Room and device names come from the home dashboard (/api/state); orders go through its routes, nothing else.
'use strict';
const { t, tn } = require('./i18n');
const API = process.env.MAISON_API || 'http://127.0.0.1:8787';
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, "'");
let plan = null; // dry-run mode (tests): orders are noted instead of being sent
const call = async (method, p, body) => { if (plan && method !== 'GET') { plan.push(`${method} ${p} ${body ? JSON.stringify(body) : ''}`); return {}; } const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || `response ${r.status}`); return j; };
// Words of a room in the sentence -> devices of that room (dashboard names, accents ignored).
// Generic list: adapt it to the room names of your own home dashboard.
const ROOM = [['chambre', /chambre|bedroom/], ['salle a manger', /salle a manger|dining room|\bsam\b/], ['salon', /salon|living room|lounge/], ['en bas', /en bas|rez|downstairs|ground floor/], ['bureau', /bureau|office|study/], ['entree', /entree|entrance|hallway/], ['bibliotheque', /biblio|library|bookcase/], ['tv', /gradient|tele|tv/]];
const num = (f) => { const m = /(\d+(?:[.,]\d+)?)\s*(%|pour ?cent|percent|degres?|degrees?|°)?/.exec(f); return m ? { n: parseFloat(m[1].replace(',', '.')), unit: m[2] || '' } : null; };

async function run(text, opts = {}) { plan = opts.dry ? [] : null; try { const r = await run1(text); return plan ? { ...r, plan } : r; } finally { plan = null; } }
async function run1(text) {
  const f = fold(text), st = await call('GET', '/api/state');
  const off = /\b(eteins|eteint|eteindre|coupe|couper|ferme|off|stop|close|shut|kill)\b/.test(f), on = !off && /\b(allume|allumer|on|ouvre|lance|mets|met|demarre|open|start|launch|set|put|activate)\b/.test(f);
  const room = (ROOM.find(([, re]) => re.test(f)) || [])[0];
  let woke = false; // the TV was switched on by this very command

  // ---- heating (radiators) ----
  if (/\b(chauffage|radiateurs?|chauffe|heating|radiators?|heater|thermostat|heat)\b/.test(f)) {
    const rads = (st.climate.devices || []).filter((d) => /radiator/i.test(d.type || '')), n = num(f);
    const target = rads.filter((d) => !room || fold(d.name).includes(room));
    if (!target.length) return { ok: false, said: t('I cannot find a radiator for "{room}".', { room }) };
    const temp = off ? 5 : n ? n.n : null; if (temp == null) return { ok: false, said: t('Which temperature? (e.g. "heating to 19")') };
    for (const d of target) await call('POST', `/api/radiator/${d.id}`, { target: temp });
    return { ok: true, said: target.length > 1 ? t('Radiators at {temp} °C', { temp }) : t('{name} at {temp} °C', { name: target[0].name, temp }) };
  }
  // ---- air conditioning ----
  if (/\b(clim|climatisation|climatiseur|air conditioning|air con|aircon|ac)\b/.test(f)) {
    const r = (st.climate.remotes || []).find((x) => /air|clim/i.test(`${x.type} ${x.name}`)); if (!r) return { ok: false, said: t('No air conditioning in the dashboard.') };
    await call('POST', `/api/remote/${r.id}`, { on: !off }); return { ok: true, said: off ? t('Air conditioning off') : t('Air conditioning on') };
  }
  // ---- TV ----
  if (/\b(tele|tv|television|telly|netflix|youtube|plex|disney|prime video|apple tv|ps5|playstation|hdmi)\b/.test(f) && !/\b(gradient|lumiere|lampe|light|lamp)\b/.test(f)) {
    const tv = st.tv || {}, apps = tv.apps || [], inputs = tv.inputs || [];
    const app = apps.find((a) => f.includes(fold(a.name))) || (/\bdisney/.test(f) && apps.find((a) => /disney/i.test(a.name))) || (/\bprime/.test(f) && apps.find((a) => /prime/i.test(a.name)));
    const input = /ps5|playstation/.test(f) ? inputs.find((i) => /ps5|playstation/i.test(i.name)) : (/hdmi ?(\d)/.exec(f) && inputs.find((i) => i.id === 'HDMI_' + /hdmi ?(\d)/.exec(f)[1]));
    const n = num(f);
    if (off && !app && !/\b(son|volume|sound)\b/.test(f)) { await call('POST', '/api/tv', { action: 'off' }); return { ok: true, said: t('TV off') }; }
    if (/\b(volume|son|sound)\b/.test(f) && n) { await call('POST', '/api/tv', { action: 'volume', value: Math.round(n.n) }); return { ok: true, said: t('TV volume at {n}', { n: Math.round(n.n) }) }; }
    if (/\b(coupe le son|mute|muted|muet)\b/.test(f)) { await call('POST', '/api/tv', { action: 'mute', value: true }); return { ok: true, said: t('TV sound muted') }; }
    if (/\b(pause)\b/.test(f)) { await call('POST', '/api/tv', { action: 'pause' }); return { ok: true, said: t('Pause') }; }
    if (/\b(reprends|play|lecture|resume)\b/.test(f)) { await call('POST', '/api/tv', { action: 'play' }); return { ok: true, said: t('Play') }; }
    if (!tv.online) { await call('POST', '/api/tv', { action: 'on' }); woke = true; if (app || input) if (!plan) await new Promise((r) => setTimeout(r, 6000)); }
    if (input) { await call('POST', '/api/tv', { action: 'input', value: input.id }); return { ok: true, said: woke ? t('TV on, input {name}', { name: input.name }) : t('Input {name}', { name: input.name }) }; }
    if (app) { await call('POST', '/api/tv', { action: 'launch', value: app.id }); return { ok: true, said: woke ? t('TV on, {name} launched', { name: app.name }) : t('{name} launched', { name: app.name }) }; }
    // "put Bluey on the TV" (French: "lance Bluey sur la tele"): we open Plex; picking the episode is done on the TV
    const what = /\b(?:lance|mets|met|play|put on|launch|start|open|watch)\s+(.+?)\s+(?:sur la|on the|on) (?:tele|tv|television|telly)/.exec(f);
    if (what) { const plex = apps.find((a) => /plex/i.test(a.name)); if (plex) { await call('POST', '/api/tv', { action: 'launch', value: plex.id }); return { ok: true, said: woke ? t('TV on, Plex opened: "{what}" is to be picked in Plex', { what: what[1] }) : t('Plex opened on the TV: "{what}" is to be picked in Plex', { what: what[1] }) }; } }
    if (on && !woke) { await call('POST', '/api/tv', { action: 'on' }); return { ok: true, said: t('TV on') }; }
    if (woke) return { ok: true, said: t('TV on') };
    return { ok: false, said: t('I did not understand the TV command.') };
  }
  // ---- speakers ----
  if (/\b(enceintes?|google home|musique|speakers?|music)\b/.test(f)) {
    const sps = (st.speakers || []).filter((s) => !room || fold(s.name).includes(room)), n = num(f);
    if (!sps.length) return { ok: false, said: t('Speaker not found.') };
    for (const s of sps) await call('POST', `/api/speaker/${s.host}`, n ? { level: Math.round(n.n) } : { muted: off });
    const many = sps.length > 1, name = sps[0].name, lvl = n && Math.round(n.n);
    return { ok: true, said: n ? (many ? t('Speakers: volume {n}', { n: lvl }) : t('{name}: volume {n}', { name, n: lvl }))
      : off ? (many ? t('Speakers: sound off') : t('{name}: sound off', { name })) : (many ? t('Speakers: sound back on') : t('{name}: sound back on', { name })) };
  }
  // ---- lights (Hue) ----
  const groups = st.hue.groups || [], lights = st.hue.lights || [], n = num(f);
  const bri = /\b(tamise|doucement|faible|tamisee?|dim|dimmed|low|softly)\b/.test(f) ? 30 : n && /%|pour|percent/.test(n.unit) ? n.n : n && /\b(a|to|at)\b/.test(f) && !off ? n.n : null;
  const cmd = off ? { on: false } : bri != null ? { bri: Math.max(1, Math.round(bri * 2.54)) } : { on: true };
  const all = /\b(tout|toutes|partout|maison|all|everything|everywhere|whole house)\b/.test(f) && !room;
  if (all) { await call('PUT', '/api/hue/group/0', cmd); return { ok: true, said: off ? t('All lights off') : bri != null ? t('All lights at {bri} %', { bri: Math.round(bri) }) : t('All lights on') }; }
  // a precisely named lamp wins over the room
  const light = lights.filter((l) => { const w = fold(l.name).split(/\s+/).filter((x) => x.length > 3 && !['lampe', 'suspension', 'plafonnier', 'ambiance', 'white', 'candle', 'salon', 'chambre', 'entre', 'entree', 'bureau', 'cuisine', 'salle', 'manger', 'bibliotheque'].includes(x)); return w.length && w.every((x) => f.includes(x)); })
    .sort((a, b) => b.name.length - a.name.length)[0];
  const group = room && groups.find((g) => fold(g.name).includes(room));
  const said = (name) => off ? t('{name} off', { name }) : bri != null ? t('{name} at {bri} %', { name, bri: Math.round(bri) }) : t('{name} on', { name });
  if (light && (!group || fold(light.name).split(/\s+/).length > 1 && !/\b(pieces?|tout le|room|whole)\b/.test(f))) { await call('PUT', `/api/hue/light/${light.id}`, cmd); return { ok: true, said: said(light.name) }; }
  if (group) { await call('PUT', `/api/hue/group/${group.id}`, cmd); return { ok: true, said: said(group.name) }; }
  if (room) { const ls = lights.filter((l) => fold(l.name).includes(room.slice(0, 5))); if (ls.length) { for (const l of ls) await call('PUT', `/api/hue/light/${l.id}`, cmd); return { ok: true, said: off ? tn(ls.length, '{n} light "{room}" off', '{n} lights "{room}" off', { room }) : tn(ls.length, '{n} light "{room}" on', '{n} lights "{room}" on', { room }) }; } }
  const rooms = groups.map((g) => g.name).join(', ');
  return { ok: false, said: off ? t('I did not find what to turn off. Rooms: {rooms}.', { rooms }) : t('I did not find what to turn on. Rooms: {rooms}.', { rooms }) };
}

module.exports = { run };
